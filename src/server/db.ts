import fs from "node:fs/promises";
import path from "node:path";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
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
  PricingRule,
  ProductTypeMetric,
} from "@/server/types";

declare global {
  // eslint-disable-next-line no-var
  var __adarediSysMysqlPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __adarediSysMysqlInitPromise: Promise<void> | undefined;
}

function getDatabaseUrl(): string | null {
  if (process.env.ADAREDI_DB_PATH) return null;
  const url = (process.env.DATABASE_URL || "").trim();
  return url.length > 0 && url.startsWith("mysql") ? url : null;
}

export function getDatabaseMode(): "mysql" | "local-json" {
  return getDatabaseUrl() ? "mysql" : "local-json";
}

function getDataFilePath(): string {
  if (process.env.ADAREDI_DB_PATH) {
    return path.resolve(process.env.ADAREDI_DB_PATH);
  }
  return path.join(process.cwd(), "data", "adaredi-orders.json");
}

function getMysqlPool(): Pool {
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
      maxIdle: 2,
      idleTimeout: 30_000,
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
          created_at TIMESTAMP NOT NULL,
          waybill_no VARCHAR(50) NOT NULL UNIQUE,
          customer_name VARCHAR(150) NOT NULL,
          primary_phone VARCHAR(20) NOT NULL,
          secondary_phone VARCHAR(20),
          address VARCHAR(500) NOT NULL,
          nearest_city VARCHAR(100) NOT NULL,
          district VARCHAR(100) NOT NULL,
          weight DECIMAL(10,2),
          delivery_charge DECIMAL(12,2) DEFAULT 0 NOT NULL,
          cod_value DECIMAL(12,2) DEFAULT 0 NOT NULL,
          discount DECIMAL(12,2) DEFAULT 0 NOT NULL,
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

export async function readStore(): Promise<AdarediStoreData> {
  if (getDatabaseMode() === "mysql") {
    const pool = await ensureMysqlInit();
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
        createdAt: toIso(r.created_at),
        waybillNo: String(r.waybill_no),
        customerName: String(r.customer_name),
        primaryPhone: String(r.primary_phone),
        secondaryPhone: r.secondary_phone ? String(r.secondary_phone) : null,
        address: String(r.address),
        nearestCity: String(r.nearest_city),
        district: String(r.district),
        weight: r.weight !== null && r.weight !== undefined ? Number(r.weight) : null,
        deliveryCharge: Number(r.delivery_charge),
        codValue: Number(r.cod_value),
        discount: Number(r.discount),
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

    const pricingRules: PricingRule[] = ruleRows.map((r) => ({
      id: Number(r.id),
      itemKey: String(r.item_key),
      bedsheetType: r.bedsheet_type ? (String(r.bedsheet_type) as BedsheetType) : null,
      bedSize: r.bed_size ? (String(r.bed_size) as BedSize) : null,
      itemLabel: String(r.item_label),
      sellingPrice: Number(r.selling_price),
      unitProfit: Number(r.unit_profit),
      updatedAt: r.updated_at ? toIso(r.updated_at) : null,
    }));

    return {
      nextOrderId: maxOrderId + 1,
      nextItemId: maxItemId + 1,
      orders,
      pricingRules,
    };
  }

  const filePath = await ensureLocalFile();
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw) as AdarediStoreData;
}

export async function mutateStore<T>(
  mutator: (data: AdarediStoreData) => T | Promise<T>
): Promise<T> {
  const task = writeQueue.then(async () => {
    const data = await readStore();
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
          await conn.query(
            `INSERT INTO orders (
               id, created_at, waybill_no, customer_name, primary_phone, secondary_phone,
               address, nearest_city, district, weight, delivery_charge, cod_value, discount,
               total_selling_price, gross_profit, net_profit, curfox_sync_status,
               curfox_sync_message, curfox_synced_at, curfox_last_status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               created_at = VALUES(created_at), waybill_no = VALUES(waybill_no),
               customer_name = VALUES(customer_name), primary_phone = VALUES(primary_phone),
               secondary_phone = VALUES(secondary_phone), address = VALUES(address),
               nearest_city = VALUES(nearest_city), district = VALUES(district),
               weight = VALUES(weight), delivery_charge = VALUES(delivery_charge),
               cod_value = VALUES(cod_value), discount = VALUES(discount),
               total_selling_price = VALUES(total_selling_price), gross_profit = VALUES(gross_profit),
               net_profit = VALUES(net_profit), curfox_sync_status = VALUES(curfox_sync_status),
               curfox_sync_message = VALUES(curfox_sync_message), curfox_synced_at = VALUES(curfox_synced_at),
               curfox_last_status = VALUES(curfox_last_status)`,
            [
              o.id,
              toMysqlTs(o.createdAt),
              o.waybillNo,
              o.customerName,
              o.primaryPhone,
              o.secondaryPhone ?? null,
              o.address,
              o.nearestCity,
              o.district,
              o.weight ?? null,
              o.deliveryCharge,
              o.codValue,
              o.discount,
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
      } catch (err) {
        await conn.rollback();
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
      totalRevenue += o.totalSellingPrice;
      grossProfit += o.grossProfit;
      netProfit += o.netProfit;
      totalDiscount += o.discount;
      totalDeliveryCharge += o.deliveryCharge;
      totalCod += o.codValue;
      for (const it of o.items) {
        totalItems += it.quantity;
      }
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

  return {
    periodDays,
    ...summary,
    dailyTrend,
    currentMonthOrders: monthSum.totalOrders,
    currentMonthItems: monthSum.totalItems,
    currentMonthRevenue: monthSum.totalRevenue,
    currentMonthGrossProfit: monthSum.grossProfit,
    currentMonthNetProfit: monthSum.netProfit,
    currentMonthCodTotal: monthSum.totalCod,
    currentMonthAvgOrderValue: monthSum.avgOrderValue,
    currentMonthAvgProfitPerOrder: monthSum.avgNetProfit,
    currentMonthTopDistrict: monthDistricts[0]?.label ?? "—",
    currentMonthTopCity: monthCities[0]?.label ?? "—",
    currentMonthBestProductType: monthTypes[0]?.type ?? "—",
    currentMonthTopBedSize: monthSizes[0]?.label ?? "—",
    byDistrict: groupLabel(filtered, (o) => o.district),
    byCity: groupLabel(filtered, (o) => o.nearestCity).slice(0, 8),
    byBedsheetType: groupTypes(filtered),
    byBedSize: groupBedSizes(filtered),
    byBeddingDesign: groupDesigns(filtered),
    recentOrders: filtered.slice(0, 10).map((o) => ({
      id: o.id,
      waybillNo: o.waybillNo,
      customerName: o.customerName,
      district: o.district,
      createdAt: o.createdAt,
      totalSellingPrice: o.totalSellingPrice,
      netProfit: o.netProfit,
      itemCount: o.items.reduce((s, it) => s + it.quantity, 0),
    })),
  };
}
