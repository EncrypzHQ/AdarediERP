import fs from "node:fs/promises";
import path from "node:path";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import {
  formatDesignLabel,
  getCollectionCodePrefix,
  normalizeDesignCode,
} from "@/lib/design-code";
import { getDatabaseMode, getMysqlPool } from "@/server/db";
import type { CatalogDesign, DesignCollection } from "@/server/types";

export { formatDesignLabel };

declare global {
  // eslint-disable-next-line no-var
  var __adarediDesignsInitPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __adarediDesignsPrefixMigrated: boolean | undefined;
}

interface LocalDesignsStore {
  nextCollectionId: number;
  nextDesignId: number;
  collections: DesignCollection[];
  designs: Array<{
    id: number;
    designCode: string;
    name: string | null;
    collectionId: number;
    imageUrl: string;
    createdAt: string;
  }>;
}

const DEFAULT_COLLECTIONS: Array<{
  slug: string;
  name: string;
  description: string;
}> = [
  {
    slug: "twill-cotton",
    name: "Twill Cotton Collection",
    description: "Diagonal-weave Twill Cotton bedsheet designs (90-inch length)",
  },
  {
    slug: "fully-cotton",
    name: "100% Fully Cotton Collection",
    description: "100% pure cotton extra-length bedsheet designs (100-inch length)",
  },
  {
    slug: "botanical-nature",
    name: "Botanical & Nature",
    description: "Peonies, orchids, ginkgo leaves & floral prints",
  },
  {
    slug: "coastal-serene",
    name: "Coastal & Serene",
    description: "Indigo palm fronds, ocean weaves & cottage plaids",
  },
  {
    slug: "playful-kids",
    name: "Playful & Kids",
    description: "Kids, animal, pastel & festive prints",
  },
];

export function slugifyCollection(input: string): string {
  const base = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (base || `collection-${Date.now()}`).slice(0, 120);
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  const str = String(val);
  const d = new Date(str.includes("T") ? str : str.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function getLocalDesignsPath(): string {
  if (process.env.ADAREDI_DB_PATH) {
    const base = path.resolve(process.env.ADAREDI_DB_PATH);
    return `${base}.designs.json`;
  }
  return path.join(process.cwd(), "data", "adaredi-designs.json");
}

async function readLocalDesignsStore(): Promise<LocalDesignsStore> {
  const filePath = getLocalDesignsPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as LocalDesignsStore;
  } catch {
    const now = new Date().toISOString();
    const seeded: LocalDesignsStore = {
      nextCollectionId: DEFAULT_COLLECTIONS.length + 1,
      nextDesignId: 1,
      collections: DEFAULT_COLLECTIONS.map((c, idx) => ({
        id: idx + 1,
        slug: c.slug,
        name: c.name,
        description: c.description,
        createdAt: now,
      })),
      designs: [],
    };
    await writeLocalDesignsStore(seeded);
    return seeded;
  }
}

async function writeLocalDesignsStore(store: LocalDesignsStore): Promise<void> {
  const filePath = getLocalDesignsPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
  await fs.rename(tmp, filePath);
}

async function ensureDesignsTables(): Promise<Pool> {
  const pool = getMysqlPool();
  if (!globalThis.__adarediDesignsInitPromise) {
    globalThis.__adarediDesignsInitPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS erp_collections (
          id BIGINT PRIMARY KEY AUTO_INCREMENT,
          slug VARCHAR(120) NOT NULL UNIQUE,
          name VARCHAR(200) NOT NULL,
          description VARCHAR(500) NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS erp_designs (
          id BIGINT PRIMARY KEY AUTO_INCREMENT,
          design_code VARCHAR(80) NOT NULL UNIQUE,
          name VARCHAR(200) NULL,
          collection_id BIGINT NOT NULL,
          image_data MEDIUMTEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT fk_erp_designs_collection
            FOREIGN KEY (collection_id) REFERENCES erp_collections(id)
            ON DELETE RESTRICT
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      const [cntRows] = await pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM erp_collections"
      );
      if (Number(cntRows[0]?.cnt ?? 0) === 0) {
        // Read existing collection names from storefront adaredi_collections (read-only) if present
        let seededFromStorefront = false;
        try {
          const [tblRows] = await pool.query<RowDataPacket[]>(
            "SHOW TABLES LIKE 'adaredi_collections'"
          );
          if (tblRows.length > 0) {
            const [sfCols] = await pool.query<RowDataPacket[]>(
              "SELECT slug, name, subtitle FROM adaredi_collections ORDER BY sort_order ASC, name ASC"
            );
            if (sfCols.length > 0) {
              for (const row of sfCols) {
                const slug = String(row.slug || "").trim().slice(0, 120);
                const name = String(row.name || "").trim().slice(0, 200);
                const desc = row.subtitle
                  ? String(row.subtitle).trim().slice(0, 500)
                  : null;
                if (slug && name) {
                  await pool.query(
                    `INSERT IGNORE INTO erp_collections (slug, name, description)
                     VALUES (?, ?, ?)`,
                    [slug, name, desc]
                  );
                }
              }
              seededFromStorefront = true;
            }
          }
        } catch {
          // Fallback to default collections
        }

        if (!seededFromStorefront) {
          for (const c of DEFAULT_COLLECTIONS) {
            await pool.query(
              `INSERT IGNORE INTO erp_collections (slug, name, description)
               VALUES (?, ?, ?)`,
              [c.slug, c.name, c.description]
            );
          }
        }
      }
    })();
  }

  try {
    await globalThis.__adarediDesignsInitPromise;
  } catch (err) {
    globalThis.__adarediDesignsInitPromise = undefined;
    throw err;
  }

  if (!globalThis.__adarediDesignsPrefixMigrated) {
    const [existingRows] = await pool.query<RowDataPacket[]>(`
      SELECT d.id, d.design_code, c.slug, c.name AS collection_name
      FROM erp_designs d
      INNER JOIN erp_collections c ON c.id = d.collection_id
    `);
    for (const r of existingRows) {
      const col = {
        slug: String(r.slug),
        name: String(r.collection_name),
      };
      if (!getCollectionCodePrefix(col)) continue;
      const currentCode = String(r.design_code);
      const normalized = normalizeDesignCode(currentCode, col);
      if (normalized && normalized !== currentCode) {
        const [conflict] = await pool.query<RowDataPacket[]>(
          "SELECT id FROM erp_designs WHERE LOWER(design_code) = LOWER(?) AND id <> ? LIMIT 1",
          [normalized, Number(r.id)]
        );
        if (conflict.length === 0) {
          await pool.query(
            "UPDATE erp_designs SET design_code = ? WHERE id = ?",
            [normalized, Number(r.id)]
          );
        }
      }
    }
    globalThis.__adarediDesignsPrefixMigrated = true;
  }

  return pool;
}

export async function listCollections(): Promise<DesignCollection[]> {
  if (getDatabaseMode() === "mysql") {
    const pool = await ensureDesignsTables();
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT
        c.id,
        c.slug,
        c.name,
        c.description,
        c.created_at,
        COUNT(d.id) AS design_count
      FROM erp_collections c
      LEFT JOIN erp_designs d ON d.collection_id = c.id
      GROUP BY c.id, c.slug, c.name, c.description, c.created_at
      ORDER BY c.id ASC
    `);
    return rows.map((r) => ({
      id: Number(r.id),
      slug: String(r.slug),
      name: String(r.name),
      description: r.description ? String(r.description) : null,
      designCount: Number(r.design_count ?? 0),
      createdAt: toIso(r.created_at),
    }));
  }

  const store = await readLocalDesignsStore();
  return store.collections.map((c) => ({
    ...c,
    designCount: store.designs.filter((d) => d.collectionId === c.id).length,
  }));
}

export async function createCollection(input: {
  name: string;
  description?: string | null;
}): Promise<DesignCollection> {
  const name = input.name.trim();
  const description = input.description?.trim() || null;
  let slug = slugifyCollection(name);

  if (getDatabaseMode() === "mysql") {
    const pool = await ensureDesignsTables();
    const [existing] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM erp_collections WHERE LOWER(name) = LOWER(?) OR slug = ? LIMIT 1",
      [name, slug]
    );
    if (existing.length > 0) {
      throw new Error(`DUPLICATE:Collection "${name}" already exists`);
    }

    const [res] = await pool.query<ResultSetHeader>(
      "INSERT INTO erp_collections (slug, name, description) VALUES (?, ?, ?)",
      [slug, name, description]
    );
    return {
      id: Number(res.insertId),
      slug,
      name,
      description,
      designCount: 0,
      createdAt: new Date().toISOString(),
    };
  }

  const store = await readLocalDesignsStore();
  if (
    store.collections.some(
      (c) => c.name.toLowerCase() === name.toLowerCase() || c.slug === slug
    )
  ) {
    slug = `${slug}-${store.nextCollectionId}`;
    if (
      store.collections.some((c) => c.name.toLowerCase() === name.toLowerCase())
    ) {
      throw new Error(`DUPLICATE:Collection "${name}" already exists`);
    }
  }
  const created: DesignCollection = {
    id: store.nextCollectionId++,
    slug,
    name,
    description,
    designCount: 0,
    createdAt: new Date().toISOString(),
  };
  store.collections.push(created);
  await writeLocalDesignsStore(store);
  return created;
}

export async function deleteCollection(id: number): Promise<void> {
  if (getDatabaseMode() === "mysql") {
    const pool = await ensureDesignsTables();
    const [cnt] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS c FROM erp_designs WHERE collection_id = ?",
      [id]
    );
    if (Number(cnt[0]?.c ?? 0) > 0) {
      throw new Error(
        "IN_USE:Cannot delete a collection that still contains designs. Move or delete its designs first."
      );
    }
    const [res] = await pool.query<ResultSetHeader>(
      "DELETE FROM erp_collections WHERE id = ?",
      [id]
    );
    if (res.affectedRows === 0) {
      throw new Error(`NOT_FOUND:Collection not found: ${id}`);
    }
    return;
  }

  const store = await readLocalDesignsStore();
  if (store.designs.some((d) => d.collectionId === id)) {
    throw new Error(
      "IN_USE:Cannot delete a collection that still contains designs. Move or delete its designs first."
    );
  }
  const idx = store.collections.findIndex((c) => c.id === id);
  if (idx === -1) throw new Error(`NOT_FOUND:Collection not found: ${id}`);
  store.collections.splice(idx, 1);
  await writeLocalDesignsStore(store);
}

export async function listDesigns(
  collectionId?: number | null
): Promise<CatalogDesign[]> {
  if (getDatabaseMode() === "mysql") {
    const pool = await ensureDesignsTables();
    const params: unknown[] = [];
    const where =
      collectionId && Number.isFinite(collectionId)
        ? (params.push(collectionId), "WHERE d.collection_id = ?")
        : "";
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT
         d.id,
         d.design_code,
         d.name,
         d.collection_id,
         d.image_data,
         d.created_at,
         c.name AS collection_name,
         c.slug AS collection_slug
       FROM erp_designs d
       INNER JOIN erp_collections c ON c.id = d.collection_id
       ${where}
       ORDER BY d.created_at DESC, d.id DESC`,
      params
    );

    return rows.map((r) => ({
      id: Number(r.id),
      designCode: String(r.design_code),
      name: r.name ? String(r.name) : null,
      collectionId: Number(r.collection_id),
      collectionName: String(r.collection_name),
      collectionSlug: String(r.collection_slug),
      imageUrl: String(r.image_data),
      createdAt: toIso(r.created_at),
    }));
  }

  const store = await readLocalDesignsStore();
  const colMap = new Map(store.collections.map((c) => [c.id, c]));
  return store.designs
    .filter((d) => (!collectionId ? true : d.collectionId === collectionId))
    .slice()
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
        b.id - a.id
    )
    .map((d) => {
      const col = colMap.get(d.collectionId);
      return {
        id: d.id,
        designCode: d.designCode,
        name: d.name,
        collectionId: d.collectionId,
        collectionName: col?.name ?? "Unknown Collection",
        collectionSlug: col?.slug ?? "unknown",
        imageUrl: d.imageUrl,
        createdAt: d.createdAt,
      };
    });
}

export async function createDesign(input: {
  designCode: string;
  name?: string | null;
  collectionId: number;
  imageUrl: string;
}): Promise<CatalogDesign> {
  const rawCode = input.designCode.trim();
  const name = input.name?.trim() || null;
  const imageUrl = input.imageUrl.trim();
  const collectionId = Number(input.collectionId);

  if (getDatabaseMode() === "mysql") {
    const pool = await ensureDesignsTables();
    const [cols] = await pool.query<RowDataPacket[]>(
      "SELECT id, slug, name FROM erp_collections WHERE id = ? LIMIT 1",
      [collectionId]
    );
    if (cols.length === 0) {
      throw new Error("NOT_FOUND:Selected collection does not exist");
    }

    const colMeta = {
      slug: String(cols[0].slug),
      name: String(cols[0].name),
    };
    const designCode = normalizeDesignCode(rawCode, colMeta);
    if (!designCode) {
      throw new Error("INVALID:Design code is required");
    }

    const [dup] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM erp_designs WHERE LOWER(design_code) = LOWER(?) LIMIT 1",
      [designCode]
    );
    if (dup.length > 0) {
      throw new Error(
        `DUPLICATE:Design code "${designCode}" already exists`
      );
    }

    const [res] = await pool.query<ResultSetHeader>(
      `INSERT INTO erp_designs (design_code, name, collection_id, image_data)
       VALUES (?, ?, ?, ?)`,
      [designCode, name, collectionId, imageUrl]
    );

    return {
      id: Number(res.insertId),
      designCode,
      name,
      collectionId,
      collectionName: colMeta.name,
      collectionSlug: colMeta.slug,
      imageUrl,
      createdAt: new Date().toISOString(),
    };
  }

  const store = await readLocalDesignsStore();
  const col = store.collections.find((c) => c.id === collectionId);
  if (!col) throw new Error("NOT_FOUND:Selected collection does not exist");

  const designCode = normalizeDesignCode(rawCode, col);
  if (!designCode) {
    throw new Error("INVALID:Design code is required");
  }

  if (
    store.designs.some(
      (d) => d.designCode.toLowerCase() === designCode.toLowerCase()
    )
  ) {
    throw new Error(`DUPLICATE:Design code "${designCode}" already exists`);
  }

  const created = {
    id: store.nextDesignId++,
    designCode,
    name,
    collectionId,
    imageUrl,
    createdAt: new Date().toISOString(),
  };
  store.designs.unshift(created);
  await writeLocalDesignsStore(store);

  return {
    ...created,
    collectionName: col.name,
    collectionSlug: col.slug,
  };
}

export async function updateDesign(
  id: number,
  input: {
    designCode: string;
    name?: string | null;
    collectionId: number;
    imageUrl: string;
  }
): Promise<CatalogDesign> {
  const rawCode = input.designCode.trim();
  const name = input.name?.trim() || null;
  const imageUrl = input.imageUrl.trim();
  const collectionId = Number(input.collectionId);

  if (getDatabaseMode() === "mysql") {
    const pool = await ensureDesignsTables();
    const [existing] = await pool.query<RowDataPacket[]>(
      "SELECT id, created_at FROM erp_designs WHERE id = ? LIMIT 1",
      [id]
    );
    if (existing.length === 0) {
      throw new Error(`NOT_FOUND:Design not found: ${id}`);
    }

    const [cols] = await pool.query<RowDataPacket[]>(
      "SELECT id, slug, name FROM erp_collections WHERE id = ? LIMIT 1",
      [collectionId]
    );
    if (cols.length === 0) {
      throw new Error("NOT_FOUND:Selected collection does not exist");
    }

    const colMeta = {
      slug: String(cols[0].slug),
      name: String(cols[0].name),
    };
    const designCode = normalizeDesignCode(rawCode, colMeta);
    if (!designCode) {
      throw new Error("INVALID:Design code is required");
    }

    const [dup] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM erp_designs WHERE LOWER(design_code) = LOWER(?) AND id <> ? LIMIT 1",
      [designCode, id]
    );
    if (dup.length > 0) {
      throw new Error(
        `DUPLICATE:Design code "${designCode}" already exists`
      );
    }

    await pool.query(
      `UPDATE erp_designs
       SET design_code = ?, name = ?, collection_id = ?, image_data = ?
       WHERE id = ?`,
      [designCode, name, collectionId, imageUrl, id]
    );

    return {
      id,
      designCode,
      name,
      collectionId,
      collectionName: colMeta.name,
      collectionSlug: colMeta.slug,
      imageUrl,
      createdAt: toIso(existing[0].created_at),
    };
  }

  const store = await readLocalDesignsStore();
  const target = store.designs.find((d) => d.id === id);
  if (!target) throw new Error(`NOT_FOUND:Design not found: ${id}`);
  const col = store.collections.find((c) => c.id === collectionId);
  if (!col) throw new Error("NOT_FOUND:Selected collection does not exist");

  const designCode = normalizeDesignCode(rawCode, col);
  if (!designCode) {
    throw new Error("INVALID:Design code is required");
  }

  if (
    store.designs.some(
      (d) =>
        d.id !== id && d.designCode.toLowerCase() === designCode.toLowerCase()
    )
  ) {
    throw new Error(`DUPLICATE:Design code "${designCode}" already exists`);
  }

  target.designCode = designCode;
  target.name = name;
  target.collectionId = collectionId;
  target.imageUrl = imageUrl;
  await writeLocalDesignsStore(store);

  return {
    ...target,
    collectionName: col.name,
    collectionSlug: col.slug,
  };
}

export async function deleteDesign(id: number): Promise<void> {
  if (getDatabaseMode() === "mysql") {
    const pool = await ensureDesignsTables();
    const [res] = await pool.query<ResultSetHeader>(
      "DELETE FROM erp_designs WHERE id = ?",
      [id]
    );
    if (res.affectedRows === 0) {
      throw new Error(`NOT_FOUND:Design not found: ${id}`);
    }
    return;
  }

  const store = await readLocalDesignsStore();
  const idx = store.designs.findIndex((d) => d.id === id);
  if (idx === -1) throw new Error(`NOT_FOUND:Design not found: ${id}`);
  store.designs.splice(idx, 1);
  await writeLocalDesignsStore(store);
}
