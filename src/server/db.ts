import fs from "node:fs/promises";
import path from "node:path";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import { calculateCodPayoutForecast } from "@/lib/cod-payout";
import { normalizePaymentMethod } from "@/lib/payment";
import {
  buildPricingMaps,
  calculateOrderTotals,
  createDefaultPricingRules,
  inferFabricTierFromDesign,
  isFullCottonRuleKey,
} from "@/server/pricing";
import { createAdarediSeedData } from "@/server/seed";
import type {
  AdarediStoreData,
  BedSize,
  BedsheetType,
  CurfoxSyncStatus,
  CustomerOrder,
  DailyMetric,
  DashboardView,
  DesignMetric,
  LabelMetric,
  OrderItem,
  OrderStatus,
  PricingRule,
  ProductTypeMetric,
  ShippedSmsStatus,
} from "@/server/types";

declare global {
  // eslint-disable-next-line no-var
  var __adarediSysMysqlPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __adarediSysMysqlInitPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __adarediStorefrontSyncPromise:
    | Promise<{
        storefrontLinked: boolean;
        importedCount: number;
        totalStorefrontOrders: number;
      }>
    | undefined;
  // eslint-disable-next-line no-var
  var __adarediLastStorefrontSync:
    | {
        at: number;
        storefrontLinked: boolean;
        totalStorefrontOrders: number;
      }
    | undefined;
  // eslint-disable-next-line no-var
  var __adarediStorefrontTableReady: boolean | undefined;
  // eslint-disable-next-line no-var
  var __adarediOrdersSchemaVersion: number | undefined;
  // eslint-disable-next-line no-var
  var __adarediStoreCache:
    | { data: AdarediStoreData; expiresAt: number }
    | undefined;
}

const STORE_CACHE_TTL_MS = 30_000;

export function invalidateStoreCache(): void {
  globalThis.__adarediStoreCache = undefined;
}

function getDatabaseUrl(): string | null {
  if (process.env.ADAREDI_DB_PATH) return null;
  const url = (process.env.DATABASE_URL || "").trim();
  return url.length > 0 && url.startsWith("mysql") ? url : null;
}

export function getDatabaseMode(): "mysql" | "local-json" {
  return getDatabaseUrl() ? "mysql" : "local-json";
}

export function getDatabaseMeta(): {
  mode: "mysql" | "local-json";
  provider: "TiDB Cloud" | "MySQL" | "Local JSON";
  database: string;
  host: string | null;
} {
  const uri = getDatabaseUrl();
  if (!uri) {
    return {
      mode: "local-json",
      provider: "Local JSON",
      database: "adaredi-orders.json",
      host: null,
    };
  }
  try {
    const parsed = new URL(uri);
    const host = parsed.hostname || null;
    const dbName = parsed.pathname.replace(/^\/+/, "") || "mysql";
    const provider =
      host && host.toLowerCase().includes("tidbcloud.com")
        ? "TiDB Cloud"
        : "MySQL";
    return {
      mode: "mysql",
      provider,
      database: decodeURIComponent(dbName),
      host,
    };
  } catch {
    return {
      mode: "mysql",
      provider: uri.includes("tidbcloud.com") ? "TiDB Cloud" : "MySQL",
      database: "MySQL",
      host: null,
    };
  }
}

function getDataFilePath(): string {
  if (process.env.ADAREDI_DB_PATH) {
    return path.resolve(process.env.ADAREDI_DB_PATH);
  }
  return path.join(process.cwd(), "data", "adaredi-orders.json");
}

export function getMysqlPool(): Pool {
  if (!globalThis.__adarediSysMysqlPool) {
    const uri = getDatabaseUrl();
    if (!uri) throw new Error("DATABASE_URL is not configured.");
    const isLocalHost = uri.includes("localhost") || uri.includes("127.0.0.1");
    globalThis.__adarediSysMysqlPool = mysql.createPool({
      uri,
      ...(isLocalHost
        ? {}
        : { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } }),
      waitForConnections: true,
      connectionLimit: 10,
      maxIdle: 4,
      idleTimeout: 60_000,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10_000,
      connectTimeout: 10_000,
    });
  }
  return globalThis.__adarediSysMysqlPool;
}

async function ensureMysqlInit(): Promise<Pool> {
  const pool = getMysqlPool();
  if (!globalThis.__adarediSysMysqlInitPromise) {
    globalThis.__adarediSysMysqlInitPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS orders (
          id BIGINT PRIMARY KEY AUTO_INCREMENT,
          order_no VARCHAR(100) NULL,
          created_at TIMESTAMP NOT NULL,
          waybill_no VARCHAR(50) NULL UNIQUE,
          customer_name VARCHAR(150) NOT NULL,
          primary_phone VARCHAR(20) NOT NULL,
          secondary_phone VARCHAR(20),
          address VARCHAR(500) NOT NULL,
          nearest_city VARCHAR(100) NOT NULL,
          district VARCHAR(100) NOT NULL,
          weight DECIMAL(10,2),
          delivery_charge DECIMAL(12,2) DEFAULT 0 NOT NULL,
          advance_payment DECIMAL(12,2) DEFAULT 0 NOT NULL,
          cod_value DECIMAL(12,2) DEFAULT 0 NOT NULL,
          discount DECIMAL(12,2) DEFAULT 0 NOT NULL,
          payment_method VARCHAR(30) DEFAULT 'cod' NOT NULL,
          payment_gateway_fee DECIMAL(12,2) DEFAULT 0 NOT NULL,
          order_status VARCHAR(20) DEFAULT 'ACTIVE' NOT NULL,
          payout_completed TINYINT(1) DEFAULT 0 NOT NULL,
          shipped TINYINT(1) DEFAULT 0 NOT NULL,
          shipped_at TIMESTAMP NULL,
          shipped_sms_status VARCHAR(20) NULL,
          shipped_sms_sent_at TIMESTAMP NULL,
          shipped_sms_message VARCHAR(500) NULL,
          total_selling_price DECIMAL(12,2) DEFAULT 0 NOT NULL,
          gross_profit DECIMAL(12,2) DEFAULT 0 NOT NULL,
          net_profit DECIMAL(12,2) DEFAULT 0 NOT NULL,
          curfox_sync_status VARCHAR(20) DEFAULT 'NOT_SYNCED' NOT NULL,
          curfox_sync_message VARCHAR(500),
          curfox_synced_at TIMESTAMP NULL,
          curfox_last_status VARCHAR(100)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS order_items (
          id BIGINT PRIMARY KEY AUTO_INCREMENT,
          order_id BIGINT NOT NULL,
          bedsheet_type VARCHAR(10) NOT NULL,
          bed_size VARCHAR(15) NOT NULL,
          bedding_design VARCHAR(200) NOT NULL,
          quantity INT DEFAULT 1 NOT NULL,
          pillowcase_quantity INT DEFAULT 0 NOT NULL,
          unit_selling_price DECIMAL(12,2) NOT NULL,
          unit_profit DECIMAL(12,2) NOT NULL,
          line_selling_price DECIMAL(12,2) NOT NULL,
          line_profit DECIMAL(12,2) NOT NULL,
          CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS pricing_rules (
          id BIGINT PRIMARY KEY AUTO_INCREMENT,
          item_key VARCHAR(50) NOT NULL UNIQUE,
          bedsheet_type VARCHAR(20),
          bed_size VARCHAR(20),
          item_label VARCHAR(100) NOT NULL,
          selling_price DECIMAL(12,2) NOT NULL,
          unit_profit DECIMAL(12,2) NOT NULL,
          updated_at TIMESTAMP NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS storefront_order_sync (
          storefront_order_id VARCHAR(100) PRIMARY KEY,
          order_number VARCHAR(100) NOT NULL,
          erp_order_id BIGINT NULL,
          synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      const [ruleRows] = await pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) as cnt FROM pricing_rules"
      );
      if (Number(ruleRows[0]?.cnt ?? 0) === 0) {
        const seed = createAdarediSeedData();
        for (const r of seed.pricingRules) {
          await pool.query(
            `INSERT INTO pricing_rules (item_key, bedsheet_type, bed_size, item_label, selling_price, unit_profit, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
            [
              r.itemKey,
              r.bedsheetType ?? null,
              r.bedSize ?? null,
              r.itemLabel,
              r.sellingPrice,
              r.unitProfit,
            ]
          );
        }
      }
    })();
  }
  try {
    await globalThis.__adarediSysMysqlInitPromise;
  } catch (err) {
    globalThis.__adarediSysMysqlInitPromise = undefined;
    throw err;
  }
  return pool;
}

let writeQueue: Promise<unknown> = Promise.resolve();

async function ensureLocalFile(): Promise<string> {
  const filePath = getDataFilePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    await fs.access(filePath);
  } catch {
    const seed = createAdarediSeedData();
    const tmp = `${filePath}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(seed, null, 2), "utf8");
    await fs.rename(tmp, filePath);
  }
  return filePath;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  const str = String(val);
  const d = new Date(str.includes("T") ? str : str.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function toMysqlTs(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace("T", " ");
}

function mapStorefrontBedsheetType(
  sheetStyle: unknown,
  variantId: unknown,
  sku: unknown
): BedsheetType {
  const combined = `${sheetStyle ?? ""} ${variantId ?? ""} ${sku ?? ""}`;
  return /fitted|-ft\b/i.test(combined) ? "FITTED" : "FLAT";
}

function mapStorefrontBedSize(
  size: unknown,
  variantId: unknown,
  sku: unknown
): BedSize {
  const combined = `${size ?? ""} ${variantId ?? ""} ${sku ?? ""}`;
  if (/super[\s_-]*king|-sk\b/i.test(combined)) return "SUPER_KING";
  if (/\bking\b|-kg\b/i.test(combined)) return "KING";
  if (/\bqueen\b|-qn\b/i.test(combined)) return "QUEEN";
  if (/\bdouble\b|-db\b/i.test(combined)) return "DOUBLE";
  if (/\bsingle\b|-sg\b/i.test(combined)) return "SINGLE";
  return "QUEEN";
}

const CURRENT_ORDERS_SCHEMA_VERSION = 8;

async function ensureOrderNoColumnAndMigration(pool: Pool): Promise<void> {
  if (globalThis.__adarediOrdersSchemaVersion === CURRENT_ORDERS_SCHEMA_VERSION) {
    return;
  }

  const [orderNoCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'order_no'"
  );
  if (orderNoCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN order_no VARCHAR(100) NULL AFTER id"
    );
  }

  const [waybillCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'waybill_no'"
  );
  if (waybillCol.length > 0 && String(waybillCol[0].Null).toUpperCase() === "NO") {
    await pool.query(
      "ALTER TABLE orders MODIFY COLUMN waybill_no VARCHAR(50) NULL"
    );
  }

  const [paymentMethodCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'payment_method'"
  );
  if (paymentMethodCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN payment_method VARCHAR(30) NOT NULL DEFAULT 'cod' AFTER discount"
    );
  }

  const [paymentFeeCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'payment_gateway_fee'"
  );
  if (paymentFeeCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN payment_gateway_fee DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER payment_method"
    );
  }

  const [orderStatusCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'order_status'"
  );
  if (orderStatusCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN order_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' AFTER payment_gateway_fee"
    );
  }

  const [payoutCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'payout_completed'"
  );
  if (payoutCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN payout_completed TINYINT(1) NOT NULL DEFAULT 0 AFTER order_status"
    );
  }

  const [shippedCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'shipped'"
  );
  if (shippedCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN shipped TINYINT(1) NOT NULL DEFAULT 0 AFTER payout_completed"
    );
  }

  const [shippedAtCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'shipped_at'"
  );
  if (shippedAtCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN shipped_at TIMESTAMP NULL AFTER shipped"
    );
  }

  const [advanceCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'advance_payment'"
  );
  if (advanceCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN advance_payment DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER delivery_charge"
    );
  }

  const [smsStatusCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'shipped_sms_status'"
  );
  if (smsStatusCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN shipped_sms_status VARCHAR(20) NULL AFTER shipped_at"
    );
  }

  const [smsSentAtCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'shipped_sms_sent_at'"
  );
  if (smsSentAtCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN shipped_sms_sent_at TIMESTAMP NULL AFTER shipped_sms_status"
    );
  }

  const [smsMsgCol] = await pool.query<RowDataPacket[]>(
    "SHOW COLUMNS FROM orders LIKE 'shipped_sms_message'"
  );
  if (smsMsgCol.length === 0) {
    await pool.query(
      "ALTER TABLE orders ADD COLUMN shipped_sms_message VARCHAR(500) NULL AFTER shipped_sms_sent_at"
    );
  }

  // Ensure all default pricing rule keys (including 100% Full Cotton FC_* rules) exist without overwriting user-edited rules
  const defaults = createDefaultPricingRules();
  for (const r of defaults) {
    await pool.query(
      `INSERT IGNORE INTO pricing_rules (item_key, bedsheet_type, bed_size, item_label, selling_price, unit_profit, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [
        r.itemKey,
        r.bedsheetType ?? null,
        r.bedSize ?? null,
        r.itemLabel,
        r.sellingPrice,
        r.unitProfit,
      ]
    );
  }

  // Migrate previously imported storefront orders where order_number (ADR-...) was placed into waybill_no
  await pool.query(`
    UPDATE orders
    SET order_no = waybill_no,
        waybill_no = NULL
    WHERE order_no IS NULL
      AND waybill_no LIKE 'ADR-%'
  `);

  globalThis.__adarediOrdersSchemaVersion = CURRENT_ORDERS_SCHEMA_VERSION;
}

export async function syncStorefrontOrders(options?: {
  force?: boolean;
  resyncMissing?: boolean;
}): Promise<{
  storefrontLinked: boolean;
  importedCount: number;
  totalStorefrontOrders: number;
}> {
  if (getDatabaseMode() !== "mysql") {
    return {
      storefrontLinked: false,
      importedCount: 0,
      totalStorefrontOrders: 0,
    };
  }

  const cached = globalThis.__adarediLastStorefrontSync;
  if (
    !options?.force &&
    !options?.resyncMissing &&
    cached &&
    Date.now() - cached.at < 30_000
  ) {
    return {
      storefrontLinked: cached.storefrontLinked,
      importedCount: 0,
      totalStorefrontOrders: cached.totalStorefrontOrders,
    };
  }

  if (globalThis.__adarediStorefrontSyncPromise) {
    return globalThis.__adarediStorefrontSyncPromise;
  }

  const run = (async () => {
    const pool = await ensureMysqlInit();
    await ensureOrderNoColumnAndMigration(pool);
    if (!globalThis.__adarediStorefrontTableReady) {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS storefront_order_sync (
          storefront_order_id VARCHAR(100) PRIMARY KEY,
          order_number VARCHAR(100) NOT NULL,
          erp_order_id BIGINT NULL,
          synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
      globalThis.__adarediStorefrontTableReady = true;
    }
    const [tblRows] = await pool.query<RowDataPacket[]>(
      "SHOW TABLES LIKE 'adaredi_orders'"
    );
    if (tblRows.length === 0) {
      globalThis.__adarediLastStorefrontSync = {
        at: Date.now(),
        storefrontLinked: false,
        totalStorefrontOrders: 0,
      };
      return {
        storefrontLinked: false,
        importedCount: 0,
        totalStorefrontOrders: 0,
      };
    }

    if (options?.resyncMissing) {
      await pool.query(`
        DELETE s
        FROM storefront_order_sync s
        LEFT JOIN orders o ON o.id = s.erp_order_id
        WHERE s.erp_order_id IS NULL OR o.id IS NULL
      `);
    }

    const [[countRows], [unsyncedOrders]] = await Promise.all([
      pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM adaredi_orders"
      ),
      pool.query<RowDataPacket[]>(`
        SELECT ao.*
        FROM adaredi_orders ao
        LEFT JOIN storefront_order_sync s ON s.storefront_order_id = ao.id
        WHERE s.storefront_order_id IS NULL
        ORDER BY ao.created_at ASC
      `),
    ]);

    const totalStorefrontOrders = Number(countRows[0]?.cnt ?? 0);
    if (unsyncedOrders.length === 0) {
      globalThis.__adarediLastStorefrontSync = {
        at: Date.now(),
        storefrontLinked: true,
        totalStorefrontOrders,
      };
      return {
        storefrontLinked: true,
        importedCount: 0,
        totalStorefrontOrders,
      };
    }

    const sfOrderIds = unsyncedOrders.map((r) => String(r.id));
    const placeholders = sfOrderIds.map(() => "?").join(", ");

    const [[sfItemRows], [ruleRows]] = await Promise.all([
      pool.query<RowDataPacket[]>(
        `SELECT * FROM adaredi_order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
        sfOrderIds
      ),
      pool.query<RowDataPacket[]>("SELECT * FROM pricing_rules ORDER BY id ASC"),
    ]);

    const rules: PricingRule[] = ruleRows.map((r) => ({
      id: Number(r.id),
      itemKey: String(r.item_key),
      bedsheetType: r.bedsheet_type ? (String(r.bedsheet_type) as BedsheetType) : null,
      bedSize: r.bed_size ? (String(r.bed_size) as BedSize) : null,
      itemLabel: String(r.item_label),
      sellingPrice: Number(r.selling_price),
      unitProfit: Number(r.unit_profit),
      updatedAt: r.updated_at ? toIso(r.updated_at) : null,
    }));
    const pricing = buildPricingMaps(rules);

    const itemsBySfOrder = new Map<string, RowDataPacket[]>();
    for (const row of sfItemRows) {
      const key = String(row.order_id);
      const list = itemsBySfOrder.get(key) ?? [];
      list.push(row);
      itemsBySfOrder.set(key, list);
    }

    let importedCount = 0;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [maxRows] = await conn.query<RowDataPacket[]>(
        "SELECT COALESCE(MAX(id), 0) AS maxId FROM orders"
      );
      let nextOrderId = Number(maxRows[0]?.maxId ?? 0) + 1;

      for (const ao of unsyncedOrders) {
        const sfId = String(ao.id);
        const rawOrderNo = String(ao.order_number || sfId).trim();
        const orderNo = (rawOrderNo || sfId).slice(0, 100);

        const [existingOrd] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM orders WHERE order_no = ? OR waybill_no = ? LIMIT 1",
          [orderNo, orderNo.slice(0, 50)]
        );
        if (existingOrd.length > 0) {
          const existingId = Number(existingOrd[0].id);
          await conn.query(
            `UPDATE orders
             SET order_no = COALESCE(order_no, ?),
                 waybill_no = CASE WHEN waybill_no = ? THEN NULL ELSE waybill_no END
             WHERE id = ?`,
            [orderNo, orderNo.slice(0, 50), existingId]
          );
          await conn.query(
            `INSERT INTO storefront_order_sync (storefront_order_id, order_number, erp_order_id)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE erp_order_id = VALUES(erp_order_id)`,
            [sfId, orderNo, existingId]
          );
          continue;
        }

        const rawItems = itemsBySfOrder.get(sfId) ?? [];
        const mappedItems =
          rawItems.length > 0
            ? rawItems.map((it) => {
                const bedsheetType = mapStorefrontBedsheetType(
                  it.sheet_style,
                  it.variant_id,
                  it.sku
                );
                const bedSize = mapStorefrontBedSize(
                  it.size,
                  it.variant_id,
                  it.sku
                );
                const quantity = Math.max(1, Number(it.quantity) || 1);
                const rawUnit = Number(it.unit_price);
                const isStorefrontFullCotton =
                  !String(it.product_id || "")
                    .toLowerCase()
                    .startsWith("prod-tc-") &&
                  !/\btwill\b/i.test(
                    `${it.product_name ?? ""} ${it.product_slug ?? ""} ${it.sku ?? ""}`
                  );
                const tierSellMap = isStorefrontFullCotton
                  ? pricing.fullCottonSellingPrices
                  : pricing.sellingPrices;
                const tierProfitMap = isStorefrontFullCotton
                  ? pricing.fullCottonUnitProfits
                  : pricing.unitProfits;
                const unitSellingPrice =
                  rawUnit > 0 ? rawUnit : tierSellMap[bedsheetType][bedSize];
                const unitProfit = tierProfitMap[bedsheetType][bedSize];
                const rawLine = Number(it.line_total);
                const lineSellingPrice =
                  rawLine > 0 ? rawLine : unitSellingPrice * quantity;
                const lineProfit = unitProfit * quantity;
                const beddingDesign = (
                  String(
                    it.product_name || it.product_slug || "Adaredi Bedsheet"
                  ).trim() || "Adaredi Bedsheet"
                ).slice(0, 200);

                return {
                  bedsheetType,
                  bedSize,
                  beddingDesign,
                  quantity,
                  pillowcaseQuantity: 0,
                  unitSellingPrice,
                  unitProfit,
                  lineSellingPrice,
                  lineProfit,
                };
              })
            : [
                {
                  bedsheetType: "FLAT" as BedsheetType,
                  bedSize: "QUEEN" as BedSize,
                  beddingDesign: "Website Order Item",
                  quantity: 1,
                  pillowcaseQuantity: 0,
                  unitSellingPrice:
                    Number(ao.subtotal) > 0
                      ? Number(ao.subtotal)
                      : pricing.sellingPrices.FLAT.QUEEN,
                  unitProfit: pricing.unitProfits.FLAT.QUEEN,
                  lineSellingPrice:
                    Number(ao.subtotal) > 0
                      ? Number(ao.subtotal)
                      : pricing.sellingPrices.FLAT.QUEEN,
                  unitProfitTotal: pricing.unitProfits.FLAT.QUEEN,
                  lineProfit: pricing.unitProfits.FLAT.QUEEN,
                },
              ];

        const discount = Math.max(0, Number(ao.discount_amount) || 0);
        const deliveryCharge = Math.max(0, Number(ao.shipping_fee) || 0);
        const paymentMethod = normalizePaymentMethod(ao.payment_method);
        const rawSfStatus = String(ao.status || "pending").trim().toLowerCase();
        const orderStatus: OrderStatus =
          rawSfStatus === "failed"
            ? "FAILED"
            : rawSfStatus === "cancelled"
              ? "CANCELLED"
              : rawSfStatus === "returned"
                ? "RETURNED"
                : "ACTIVE";
        const totals = calculateOrderTotals(
          mappedItems,
          discount,
          deliveryCharge,
          paymentMethod,
          orderStatus
        );

        const isCod = paymentMethod === "cod";
        const rawTotal = Number(ao.total);
        const codValue = isCod
          ? rawTotal > 0
            ? rawTotal
            : Math.max(
                0,
                totals.totalSellingPrice - discount + deliveryCharge
              )
          : 0;

        const addressParts = [ao.address_line1, ao.address_line2]
          .map((v) => String(v ?? "").trim())
          .filter(Boolean);
        const address = (addressParts.join(", ") || "Website Order").slice(
          0,
          500
        );
        const customerName = (
          String(ao.customer_name || "Customer").trim() || "Customer"
        ).slice(0, 150);
        const primaryPhone = (
          String(ao.customer_phone || "0000000000").trim() || "0000000000"
        ).slice(0, 20);
        const nearestCity = (
          String(ao.city || "Colombo").trim() || "Colombo"
        ).slice(0, 100);
        const district = (
          String(ao.district || nearestCity || "Colombo").trim() || "Colombo"
        ).slice(0, 100);
        const createdAtTs =
          toMysqlTs(toIso(ao.created_at)) ??
          toMysqlTs(new Date().toISOString());
        const statusLabel = String(ao.status || "pending").trim();
        const syncNote =
          `Website (${paymentMethod.toUpperCase()} • ${statusLabel})`.slice(
            0,
            500
          );

        const erpOrderId = nextOrderId++;
        const payoutCompleted =
          paymentMethod === "bank_transfer" ||
          paymentMethod === "payhere" ||
          paymentMethod === "payable"
            ? 1
            : 0;
        const sfShipped =
          rawSfStatus === "shipped" || rawSfStatus === "delivered" ? 1 : 0;
        await conn.query(
          `INSERT INTO orders (
             id, order_no, created_at, waybill_no, customer_name, primary_phone, secondary_phone,
             address, nearest_city, district, weight, delivery_charge, advance_payment, cod_value, discount,
             payment_method, payment_gateway_fee, order_status, payout_completed, shipped, shipped_at,
             total_selling_price, gross_profit, net_profit, curfox_sync_status,
             curfox_sync_message, curfox_synced_at, curfox_last_status
           ) VALUES (?, ?, ?, NULL, ?, ?, NULL, ?, ?, ?, 1, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NOT_SYNCED', ?, NULL, NULL)`,
          [
            erpOrderId,
            orderNo,
            createdAtTs,
            customerName,
            primaryPhone,
            address,
            nearestCity,
            district,
            deliveryCharge,
            codValue,
            discount,
            paymentMethod,
            totals.paymentGatewayFee,
            orderStatus,
            payoutCompleted,
            sfShipped,
            sfShipped ? createdAtTs : null,
            totals.totalSellingPrice,
            totals.grossProfit,
            totals.netProfit,
            syncNote,
          ]
        );

        for (const it of mappedItems) {
          await conn.query(
            `INSERT INTO order_items (
               order_id, bedsheet_type, bed_size, bedding_design, quantity,
               pillowcase_quantity, unit_selling_price, unit_profit,
               line_selling_price, line_profit
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              erpOrderId,
              it.bedsheetType,
              it.bedSize,
              it.beddingDesign,
              it.quantity,
              it.pillowcaseQuantity,
              it.unitSellingPrice,
              it.unitProfit,
              it.lineSellingPrice,
              it.lineProfit,
            ]
          );
        }

        await conn.query(
          `INSERT INTO storefront_order_sync (storefront_order_id, order_number, erp_order_id)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE erp_order_id = VALUES(erp_order_id)`,
          [sfId, orderNo, erpOrderId]
        );

        importedCount++;
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    if (importedCount > 0) {
      invalidateStoreCache();
    }

    globalThis.__adarediLastStorefrontSync = {
      at: Date.now(),
      storefrontLinked: true,
      totalStorefrontOrders,
    };

    return {
      storefrontLinked: true,
      importedCount,
      totalStorefrontOrders,
    };
  })();

  globalThis.__adarediStorefrontSyncPromise = run;
  try {
    return await run;
  } finally {
    globalThis.__adarediStorefrontSyncPromise = undefined;
  }
}

export async function readStore(options?: {
  bypassCache?: boolean;
}): Promise<AdarediStoreData> {
  if (getDatabaseMode() === "mysql") {
    const cached = globalThis.__adarediStoreCache;
    if (!options?.bypassCache && cached && Date.now() < cached.expiresAt) {
      // Trigger throttled storefront check in background without blocking read
      void syncStorefrontOrders().catch(() => {});
      return structuredClone(cached.data);
    }

    const pool = await ensureMysqlInit();
    await ensureOrderNoColumnAndMigration(pool);
    if (options?.bypassCache) {
      await syncStorefrontOrders();
    } else {
      void syncStorefrontOrders().catch(() => {});
    }
    const [[orderRows], [itemRows], [ruleRows]] = await Promise.all([
      pool.query<RowDataPacket[]>("SELECT * FROM orders ORDER BY created_at DESC, id DESC"),
      pool.query<RowDataPacket[]>("SELECT * FROM order_items ORDER BY id ASC"),
      pool.query<RowDataPacket[]>("SELECT * FROM pricing_rules ORDER BY id ASC"),
    ]);

    const itemsByOrder = new Map<number, OrderItem[]>();
    let maxItemId = 0;
    for (const r of itemRows) {
      const id = Number(r.id);
      if (id > maxItemId) maxItemId = id;
      const oid = Number(r.order_id);
      const list = itemsByOrder.get(oid) ?? [];
      list.push({
        id,
        orderId: oid,
        bedsheetType: String(r.bedsheet_type) as BedsheetType,
        bedSize: String(r.bed_size) as BedSize,
        beddingDesign: String(r.bedding_design),
        quantity: Number(r.quantity),
        pillowcaseQuantity: Number(r.pillowcase_quantity),
        unitSellingPrice: Number(r.unit_selling_price),
        unitProfit: Number(r.unit_profit),
        lineSellingPrice: Number(r.line_selling_price),
        lineProfit: Number(r.line_profit),
      });
      itemsByOrder.set(oid, list);
    }

    let maxOrderId = 0;
    const orders: CustomerOrder[] = orderRows.map((r) => {
      const id = Number(r.id);
      if (id > maxOrderId) maxOrderId = id;
      return {
        id,
        orderNo: r.order_no ? String(r.order_no) : null,
        createdAt: toIso(r.created_at),
        waybillNo: r.waybill_no ? String(r.waybill_no) : "",
        customerName: String(r.customer_name),
        primaryPhone: String(r.primary_phone),
        secondaryPhone: r.secondary_phone ? String(r.secondary_phone) : null,
        address: String(r.address),
        nearestCity: String(r.nearest_city),
        district: String(r.district),
        weight: r.weight !== null && r.weight !== undefined ? Number(r.weight) : null,
        deliveryCharge: Number(r.delivery_charge),
        advancePayment: Number(r.advance_payment ?? 0),
        codValue: Number(r.cod_value),
        discount: Number(r.discount),
        paymentMethod: normalizePaymentMethod(r.payment_method),
        paymentGatewayFee: Number(r.payment_gateway_fee ?? 0),
        orderStatus: (
          ["ACTIVE", "RETURNED", "CANCELLED", "FAILED"].includes(
            String(r.order_status || "ACTIVE").toUpperCase()
          )
            ? String(r.order_status || "ACTIVE").toUpperCase()
            : "ACTIVE"
        ) as OrderStatus,
        payoutCompleted: Number(r.payout_completed ?? 0) === 1,
        shipped: Number(r.shipped ?? 0) === 1,
        shippedAt: r.shipped_at ? toIso(r.shipped_at) : null,
        shippedSmsStatus:
          r.shipped_sms_status === "SENT" || r.shipped_sms_status === "FAILED"
            ? (String(r.shipped_sms_status) as ShippedSmsStatus)
            : null,
        shippedSmsSentAt: r.shipped_sms_sent_at
          ? toIso(r.shipped_sms_sent_at)
          : null,
        shippedSmsMessage: r.shipped_sms_message
          ? String(r.shipped_sms_message)
          : null,
        totalSellingPrice: Number(r.total_selling_price),
        grossProfit: Number(r.gross_profit),
        netProfit: Number(r.net_profit),
        curfoxSyncStatus: String(r.curfox_sync_status) as CurfoxSyncStatus,
        curfoxSyncMessage: r.curfox_sync_message ? String(r.curfox_sync_message) : null,
        curfoxSyncedAt: r.curfox_synced_at ? toIso(r.curfox_synced_at) : null,
        curfoxLastStatus: r.curfox_last_status ? String(r.curfox_last_status) : null,
        items: itemsByOrder.get(id) ?? [],
      };
    });

    const pricingRules: PricingRule[] = ruleRows.map((r) => {
      const itemKey = String(r.item_key);
      return {
        id: Number(r.id),
        itemKey,
        fabricTier:
          itemKey === "PILLOWCASE"
            ? null
            : isFullCottonRuleKey(itemKey)
              ? "FULL_COTTON"
              : "TWILL",
        bedsheetType: r.bedsheet_type
          ? (String(r.bedsheet_type) as BedsheetType)
          : null,
        bedSize: r.bed_size ? (String(r.bed_size) as BedSize) : null,
        itemLabel: String(r.item_label),
        sellingPrice: Number(r.selling_price),
        unitProfit: Number(r.unit_profit),
        updatedAt: r.updated_at ? toIso(r.updated_at) : null,
      };
    });

    const storeData: AdarediStoreData = {
      nextOrderId: maxOrderId + 1,
      nextItemId: maxItemId + 1,
      orders,
      pricingRules,
    };
    globalThis.__adarediStoreCache = {
      data: storeData,
      expiresAt: Date.now() + STORE_CACHE_TTL_MS,
    };
    return structuredClone(storeData);
  }

  const filePath = await ensureLocalFile();
  const raw = await fs.readFile(filePath, "utf8");
  const parsed = JSON.parse(raw) as AdarediStoreData;
  parsed.orders = (parsed.orders || []).map((o) => ({
    ...o,
    advancePayment: Number(o.advancePayment ?? 0),
  }));
  const existingKeys = new Set(
    (parsed.pricingRules || []).map((r) => r.itemKey.toUpperCase())
  );
  for (const def of createDefaultPricingRules()) {
    if (!existingKeys.has(def.itemKey.toUpperCase())) {
      parsed.pricingRules.push(def);
    }
  }
  return parsed;
}

export async function mutateStore<T>(
  mutator: (data: AdarediStoreData) => T | Promise<T>
): Promise<T> {
  const task = writeQueue.then(async () => {
    const data = await readStore({ bypassCache: true });
    const result = await mutator(data);

    if (getDatabaseMode() === "mysql") {
      const pool = await ensureMysqlInit();
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        // Sync pricing_rules
        for (const r of data.pricingRules) {
          await conn.query(
            `INSERT INTO pricing_rules (item_key, bedsheet_type, bed_size, item_label, selling_price, unit_profit, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               item_label = VALUES(item_label),
               selling_price = VALUES(selling_price),
               unit_profit = VALUES(unit_profit),
               updated_at = VALUES(updated_at)`,
            [
              r.itemKey,
              r.bedsheetType ?? null,
              r.bedSize ?? null,
              r.itemLabel,
              r.sellingPrice,
              r.unitProfit,
              toMysqlTs(r.updatedAt) ?? toMysqlTs(new Date().toISOString()),
            ]
          );
        }

        // Sync orders & order_items
        const orderIds = data.orders.map((o) => o.id);
        if (orderIds.length === 0) {
          await conn.query("DELETE FROM orders");
        } else {
          const marks = orderIds.map(() => "?").join(", ");
          await conn.query(`DELETE FROM orders WHERE id NOT IN (${marks})`, orderIds);
        }

        for (const o of data.orders) {
          const cleanWaybill = o.waybillNo ? o.waybillNo.trim() : "";
          const cleanOrderNo = o.orderNo ? o.orderNo.trim() : "";
          await conn.query(
            `INSERT INTO orders (
               id, order_no, created_at, waybill_no, customer_name, primary_phone, secondary_phone,
               address, nearest_city, district, weight, delivery_charge, advance_payment, cod_value, discount,
               payment_method, payment_gateway_fee, order_status, payout_completed, shipped, shipped_at,
               shipped_sms_status, shipped_sms_sent_at, shipped_sms_message,
               total_selling_price, gross_profit, net_profit, curfox_sync_status,
               curfox_sync_message, curfox_synced_at, curfox_last_status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               order_no = VALUES(order_no), created_at = VALUES(created_at), waybill_no = VALUES(waybill_no),
               customer_name = VALUES(customer_name), primary_phone = VALUES(primary_phone),
               secondary_phone = VALUES(secondary_phone), address = VALUES(address),
               nearest_city = VALUES(nearest_city), district = VALUES(district),
               weight = VALUES(weight), delivery_charge = VALUES(delivery_charge),
               advance_payment = VALUES(advance_payment),
               cod_value = VALUES(cod_value), discount = VALUES(discount),
               payment_method = VALUES(payment_method), payment_gateway_fee = VALUES(payment_gateway_fee),
               order_status = VALUES(order_status), payout_completed = VALUES(payout_completed),
               shipped = VALUES(shipped), shipped_at = VALUES(shipped_at),
               shipped_sms_status = VALUES(shipped_sms_status),
               shipped_sms_sent_at = VALUES(shipped_sms_sent_at),
               shipped_sms_message = VALUES(shipped_sms_message),
               total_selling_price = VALUES(total_selling_price), gross_profit = VALUES(gross_profit),
               net_profit = VALUES(net_profit), curfox_sync_status = VALUES(curfox_sync_status),
               curfox_sync_message = VALUES(curfox_sync_message), curfox_synced_at = VALUES(curfox_synced_at),
               curfox_last_status = VALUES(curfox_last_status)`,
            [
              o.id,
              cleanOrderNo || null,
              toMysqlTs(o.createdAt),
              cleanWaybill || null,
              o.customerName,
              o.primaryPhone,
              o.secondaryPhone ?? null,
              o.address,
              o.nearestCity,
              o.district,
              o.weight ?? null,
              o.deliveryCharge,
              o.advancePayment ?? 0,
              o.codValue,
              o.discount,
              normalizePaymentMethod(o.paymentMethod),
              o.paymentGatewayFee ?? 0,
              o.orderStatus ?? "ACTIVE",
              o.payoutCompleted ? 1 : 0,
              o.shipped ? 1 : 0,
              toMysqlTs(o.shippedAt),
              o.shippedSmsStatus ?? null,
              toMysqlTs(o.shippedSmsSentAt),
              o.shippedSmsMessage ?? null,
              o.totalSellingPrice,
              o.grossProfit,
              o.netProfit,
              o.curfoxSyncStatus,
              o.curfoxSyncMessage ?? null,
              toMysqlTs(o.curfoxSyncedAt),
              o.curfoxLastStatus ?? null,
            ]
          );

          await conn.query("DELETE FROM order_items WHERE order_id = ?", [o.id]);
          for (const it of o.items) {
            await conn.query(
              `INSERT INTO order_items (
                 order_id, bedsheet_type, bed_size, bedding_design, quantity,
                 pillowcase_quantity, unit_selling_price, unit_profit,
                 line_selling_price, line_profit
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                o.id,
                it.bedsheetType,
                it.bedSize,
                it.beddingDesign,
                it.quantity,
                it.pillowcaseQuantity,
                it.unitSellingPrice,
                it.unitProfit,
                it.lineSellingPrice,
                it.lineProfit,
              ]
            );
          }
        }

        await conn.commit();
        globalThis.__adarediStoreCache = {
          data: structuredClone(data),
          expiresAt: Date.now() + STORE_CACHE_TTL_MS,
        };
      } catch (err) {
        await conn.rollback();
        invalidateStoreCache();
        throw err;
      } finally {
        conn.release();
      }
    } else {
      const filePath = await ensureLocalFile();
      const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
      await fs.rename(tmp, filePath);
    }

    return result;
  });

  writeQueue = task.then(
    () => undefined,
    () => undefined
  );
  return task;
}

export async function buildDashboardView(periodDays: number): Promise<DashboardView> {
  const store = await readStore();
  const now = new Date();

  const fromDate =
    periodDays > 0
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - periodDays)
      : null;

  const filtered = fromDate
    ? store.orders.filter((o) => new Date(o.createdAt) >= fromDate)
    : store.orders;

  const sumOrders = (list: CustomerOrder[]) => {
    let totalOrders = list.length;
    let totalItems = 0;
    let totalRevenue = 0;
    let grossProfit = 0;
    let netProfit = 0;
    let totalDiscount = 0;
    let totalDeliveryCharge = 0;
    let totalCod = 0;

    for (const o of list) {
      const isLost =
        o.orderStatus === "RETURNED" ||
        o.orderStatus === "CANCELLED" ||
        o.orderStatus === "FAILED";
      if (!isLost) {
        totalRevenue += o.totalSellingPrice;
        grossProfit += o.grossProfit;
        totalDiscount += o.discount;
        totalCod += o.codValue;
        for (const it of o.items) {
          totalItems += it.quantity;
        }
      }
      totalDeliveryCharge += o.deliveryCharge;
      netProfit += o.netProfit;
    }

    return {
      totalOrders,
      totalItems,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      grossProfit: Math.round(grossProfit * 100) / 100,
      netProfit: Math.round(netProfit * 100) / 100,
      totalDiscount: Math.round(totalDiscount * 100) / 100,
      totalDeliveryCharge: Math.round(totalDeliveryCharge * 100) / 100,
      totalCod: Math.round(totalCod * 100) / 100,
      avgOrderValue:
        totalOrders > 0 ? Math.round((totalRevenue / totalOrders) * 100) / 100 : 0,
      avgNetProfit:
        totalOrders > 0 ? Math.round((netProfit / totalOrders) * 100) / 100 : 0,
    };
  };

  const summary = sumOrders(filtered);

  // Current month summary
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthOrders = store.orders.filter((o) => new Date(o.createdAt) >= monthStart);
  const monthSum = sumOrders(monthOrders);

  const groupLabel = (list: CustomerOrder[], keyFn: (o: CustomerOrder) => string): LabelMetric[] => {
    const map = new Map<string, LabelMetric>();
    for (const o of list) {
      const k = keyFn(o) || "Unknown";
      const cur = map.get(k) ?? { label: k, orders: 0, revenue: 0, netProfit: 0 };
      cur.orders += 1;
      cur.revenue += o.totalSellingPrice;
      cur.netProfit += o.netProfit;
      map.set(k, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  };

  const groupTypes = (list: CustomerOrder[]): ProductTypeMetric[] => {
    const map = new Map<string, ProductTypeMetric>();
    for (const o of list) {
      for (const it of o.items) {
        const cur = map.get(it.bedsheetType) ?? {
          type: it.bedsheetType,
          quantity: 0,
          revenue: 0,
        };
        cur.quantity += it.quantity;
        cur.revenue += it.lineSellingPrice;
        map.set(it.bedsheetType, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  };

  const groupBedSizes = (list: CustomerOrder[]): LabelMetric[] => {
    const map = new Map<string, LabelMetric>();
    for (const o of list) {
      for (const it of o.items) {
        const label = it.bedSize.replace(/_/g, " ");
        const cur = map.get(label) ?? { label, orders: 0, revenue: 0, netProfit: 0 };
        cur.orders += it.quantity;
        cur.revenue += it.lineSellingPrice;
        cur.netProfit += it.lineProfit;
        map.set(label, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  };

  const groupDesigns = (list: CustomerOrder[]): DesignMetric[] => {
    const map = new Map<string, DesignMetric>();
    for (const o of list) {
      for (const it of o.items) {
        const cur = map.get(it.beddingDesign) ?? {
          design: it.beddingDesign,
          quantity: 0,
          revenue: 0,
          profit: 0,
        };
        cur.quantity += it.quantity;
        cur.revenue += it.lineSellingPrice;
        cur.profit += it.lineProfit;
        map.set(it.beddingDesign, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
      .slice(0, 20);
  };

  // Daily trend
  const dailyMap = new Map<string, DailyMetric>();
  for (const o of filtered) {
    const dateKey = o.createdAt.slice(0, 10);
    const cur = dailyMap.get(dateKey) ?? {
      date: dateKey,
      orders: 0,
      revenue: 0,
      netProfit: 0,
      items: 0,
    };
    cur.orders += 1;
    cur.revenue += o.totalSellingPrice;
    cur.netProfit += o.netProfit;
    cur.items += o.items.reduce((s, it) => s + it.quantity, 0);
    dailyMap.set(dateKey, cur);
  }
  const dailyTrend = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const monthDistricts = groupLabel(monthOrders, (o) => o.district);
  const monthCities = groupLabel(monthOrders, (o) => o.nearestCity);
  const monthTypes = groupTypes(monthOrders);
  const monthSizes = groupBedSizes(monthOrders);

  const unshippedActive = store.orders.filter(
    (o) => (o.orderStatus || "ACTIVE") === "ACTIVE" && !o.shipped
  );
  const unshippedOrdersCount = unshippedActive.length;
  const unshippedBedsheetQty = unshippedActive.reduce(
    (sum, o) => sum + o.items.reduce((s, it) => s + it.quantity, 0),
    0
  );

  return {
    periodDays,
    ...summary,
    unshippedOrdersCount,
    unshippedBedsheetQty,
    dailyTrend,
    currentMonthOrders: monthSum.totalOrders,
    currentMonthItems: monthSum.totalItems,
    currentMonthRevenue: monthSum.totalRevenue,
    currentMonthGrossProfit: monthSum.grossProfit,
    currentMonthNetProfit: monthSum.netProfit,
    currentMonthCodTotal: monthSum.totalCod,
    currentMonthAvgOrderValue: monthSum.avgOrderValue,
    currentMonthAvgProfitPerOrder: monthSum.avgNetProfit,
    currentMonthTopDistrict: monthDistricts[0]?.label ?? "-",
    currentMonthTopCity: monthCities[0]?.label ?? "-",
    currentMonthBestProductType: monthTypes[0]?.type ?? "-",
    currentMonthTopBedSize: monthSizes[0]?.label ?? "-",
    byDistrict: groupLabel(filtered, (o) => o.district),
    byCity: groupLabel(filtered, (o) => o.nearestCity).slice(0, 8),
    byBedsheetType: groupTypes(filtered),
    byBedSize: groupBedSizes(filtered),
    byBeddingDesign: groupDesigns(filtered),
    recentOrders: filtered.slice(0, 10).map((o) => ({
      id: o.id,
      orderNo: o.orderNo ?? null,
      waybillNo: o.waybillNo,
      customerName: o.customerName,
      district: o.district,
      createdAt: o.createdAt,
      totalSellingPrice: o.totalSellingPrice,
      netProfit: o.netProfit,
      itemCount: o.items.reduce((s, it) => s + it.quantity, 0),
      curfoxSyncStatus: o.curfoxSyncStatus,
      curfoxLastStatus: o.curfoxLastStatus ?? null,
    })),
    codPayoutForecast: calculateCodPayoutForecast(store.orders, now),
  };
}
