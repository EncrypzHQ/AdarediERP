import fs from "node:fs/promises";
import path from "node:path";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import {
  calculateCodPayoutForecast,
  isCourierDeliveredStatus,
} from "@/lib/cod-payout";
import {
  PAYMENT_METHODS,
  getPaymentMethodConfig,
  type PaymentMethod,
} from "@/lib/payment";
import { getDatabaseMode, readStore } from "@/server/db";
import type { CodPayoutForecast } from "@/server/types";

export type FinanceEntryType = "income" | "expense";

export type FinanceCategory =
  | "fabric_raw_materials"
  | "tailoring_labor"
  | "packaging"
  | "marketing_ads"
  | "courier_delivery"
  | "rent_utilities"
  | "salaries"
  | "equipment_maintenance"
  | "wholesale_income"
  | "cod_settlement"
  | "gateway_payout"
  | "other";

export type FinanceChannel =
  | "Bank Transfer"
  | "Cash"
  | "PayHere"
  | "Payable"
  | "Koko"
  | "Mintpay"
  | "Royal Express COD";

export interface FinanceTransaction {
  id: number;
  date: string; // YYYY-MM-DD
  type: FinanceEntryType;
  category: FinanceCategory;
  description: string;
  reference: string;
  paymentChannel: FinanceChannel;
  amount: number;
  reconciled: boolean;
  notes?: string | null;
  createdAt: string;
}

export interface ChannelBreakdownRow {
  method: PaymentMethod;
  label: string;
  feePercentLabel: string;
  ordersCount: number;
  grossAmount: number;
  gatewayFees: number;
  netAfterFee: number;
}

export interface MainLedgerRow {
  rowKey: string;
  source: "manual" | "order";
  transactionId?: number;
  orderId?: number;
  date: string;
  accountCode: string;
  accountName: string;
  category: string;
  description: string;
  reference: string;
  paymentChannel: string;
  paymentMethod?: PaymentMethod;
  debit: number; // Outflow / Expense / Fee
  credit: number; // Inflow / Revenue / Income
  runningBalance: number;
  reconciled: boolean;
  notes?: string | null;
}

export interface ActiveCodOrderOption {
  id: number;
  orderNo?: string | null;
  waybillNo: string;
  customerName: string;
  district: string;
  createdAt: string;
  codValue: number;
  deliveryCharge: number;
  payoutCompleted: boolean;
  curfoxSyncStatus: "NOT_SYNCED" | "SYNCED" | "FAILED";
  curfoxLastStatus?: string | null;
  isDelivered: boolean;
  netBankPayout: number;
}

export interface FinanceDashboardData {
  periodDays: number;
  pnl: {
    ordersCount: number;
    orderRevenue: number;
    grossOrderProfit: number;
    orderDiscounts: number;
    orderDeliveryDeductions: number;
    orderGatewayFees: number;
    orderNetProfit: number;
    otherIncome: number;
    operatingExpenses: number;
    finalNetProfit: number;
    settledNetProfit: number; // Excludes pending COD, Mintpay & Koko orders
    pendingCodProfit: number;
    pendingMintpayProfit: number;
    pendingKokoProfit: number;
    netMarginPct: number;
    unreconciledCount: number;
    unreconciledAmount: number;
  };
  byPaymentChannel: ChannelBreakdownRow[];
  expensesByCategory: Array<{ category: string; amount: number }>;
  transactions: FinanceTransaction[];
  mainLedger: MainLedgerRow[];
  activeCodOrders: ActiveCodOrderOption[];
  codPayoutForecast: CodPayoutForecast;
  ledgerTotals: {
    totalCredits: number;
    totalDebits: number;
    closingBalance: number;
    pendingCodAmount: number;
    pendingMintpayAmount: number;
    pendingKokoAmount: number;
    totalPendingPayouts: number;
    settledClosingBalance: number; // Closing balance without pending COD, Mintpay & Koko
  };
}

interface LocalFinanceFile {
  nextId: number;
  transactions: FinanceTransaction[];
}

declare global {
  // eslint-disable-next-line no-var
  var __adarediFinancePool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __adarediFinanceInitPromise: Promise<void> | undefined;
}

function getDatabaseUrl(): string | null {
  if (process.env.ADAREDI_DB_PATH) return null;
  const url = (process.env.DATABASE_URL || "").trim();
  return url.length > 0 && url.startsWith("mysql") ? url : null;
}

function getLocalFinancePath(): string {
  if (process.env.ADAREDI_FINANCE_DB_PATH) {
    return path.resolve(process.env.ADAREDI_FINANCE_DB_PATH);
  }
  return path.join(process.cwd(), "data", "adaredi-finance.json");
}

function getPool(): Pool {
  if (!globalThis.__adarediFinancePool) {
    const uri = getDatabaseUrl();
    if (!uri) throw new Error("DATABASE_URL is not configured");
    const isLocalHost = uri.includes("localhost") || uri.includes("127.0.0.1");
    globalThis.__adarediFinancePool = mysql.createPool({
      uri,
      ...(isLocalHost
        ? {}
        : { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } }),
      waitForConnections: true,
      connectionLimit: 5,
      maxIdle: 2,
      idleTimeout: 30_000,
    });
  }
  return globalThis.__adarediFinancePool;
}

async function ensureFinanceTable(): Promise<Pool> {
  const pool = getPool();
  if (!globalThis.__adarediFinanceInitPromise) {
    globalThis.__adarediFinanceInitPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS finance_transactions (
          id BIGINT PRIMARY KEY AUTO_INCREMENT,
          txn_date DATE NOT NULL,
          type VARCHAR(20) NOT NULL,
          category VARCHAR(60) NOT NULL,
          description VARCHAR(300) NOT NULL,
          reference VARCHAR(120) NOT NULL DEFAULT '',
          payment_channel VARCHAR(60) NOT NULL DEFAULT 'Bank Transfer',
          amount DECIMAL(12,2) NOT NULL,
          reconciled TINYINT(1) NOT NULL DEFAULT 1,
          notes VARCHAR(500) NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_fin_date (txn_date),
          INDEX idx_fin_type (type)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
    })();
  }
  try {
    await globalThis.__adarediFinanceInitPromise;
  } catch (err) {
    globalThis.__adarediFinanceInitPromise = undefined;
    throw err;
  }
  return pool;
}

async function readLocalFinance(): Promise<LocalFinanceFile> {
  const filePath = getLocalFinancePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as LocalFinanceFile;
  } catch {
    const initial: LocalFinanceFile = { nextId: 1, transactions: [] };
    await fs.writeFile(filePath, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
}

async function writeLocalFinance(data: LocalFinanceFile): Promise<void> {
  const filePath = getLocalFinancePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tmp, filePath);
}

function normalizeDateStr(val: unknown): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  const s = String(val);
  const d = new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

export async function listFinanceTransactions(): Promise<FinanceTransaction[]> {
  if (getDatabaseMode() === "mysql") {
    const pool = await ensureFinanceTable();
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT * FROM finance_transactions ORDER BY txn_date DESC, id DESC"
    );
    return rows.map((r) => ({
      id: Number(r.id),
      date: normalizeDateStr(r.txn_date),
      type: String(r.type) as FinanceEntryType,
      category: String(r.category) as FinanceCategory,
      description: String(r.description),
      reference: String(r.reference || ""),
      paymentChannel: String(r.payment_channel || "Bank Transfer") as FinanceChannel,
      amount: Number(r.amount),
      reconciled: Number(r.reconciled) === 1,
      notes: r.notes ? String(r.notes) : null,
      createdAt: toIso(r.created_at),
    }));
  }

  const local = await readLocalFinance();
  return [...local.transactions].sort(
    (a, b) => b.date.localeCompare(a.date) || b.id - a.id
  );
}

export async function createFinanceTransaction(input: {
  date: string;
  type: FinanceEntryType;
  category: FinanceCategory;
  description: string;
  reference: string;
  paymentChannel: FinanceChannel;
  amount: number;
  reconciled: boolean;
  notes?: string | null;
}): Promise<FinanceTransaction> {
  const cleanAmount = Math.round(Math.max(0, input.amount) * 100) / 100;
  const now = new Date().toISOString();

  if (getDatabaseMode() === "mysql") {
    const pool = await ensureFinanceTable();
    const [result] = await pool.query(
      `INSERT INTO finance_transactions
         (txn_date, type, category, description, reference, payment_channel, amount, reconciled, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.date.slice(0, 10),
        input.type,
        input.category,
        input.description.trim(),
        input.reference.trim(),
        input.paymentChannel,
        cleanAmount,
        input.reconciled ? 1 : 0,
        input.notes?.trim() || null,
      ]
    );
    const insertId = Number((result as { insertId?: number }).insertId ?? 0);
    return {
      id: insertId,
      date: input.date.slice(0, 10),
      type: input.type,
      category: input.category,
      description: input.description.trim(),
      reference: input.reference.trim(),
      paymentChannel: input.paymentChannel,
      amount: cleanAmount,
      reconciled: input.reconciled,
      notes: input.notes?.trim() || null,
      createdAt: now,
    };
  }

  const local = await readLocalFinance();
  const created: FinanceTransaction = {
    id: local.nextId++,
    date: input.date.slice(0, 10),
    type: input.type,
    category: input.category,
    description: input.description.trim(),
    reference: input.reference.trim(),
    paymentChannel: input.paymentChannel,
    amount: cleanAmount,
    reconciled: input.reconciled,
    notes: input.notes?.trim() || null,
    createdAt: now,
  };
  local.transactions.unshift(created);
  await writeLocalFinance(local);
  return created;
}

export async function updateFinanceTransaction(
  id: number,
  input: {
    date: string;
    type: FinanceEntryType;
    category: FinanceCategory;
    description: string;
    reference: string;
    paymentChannel: FinanceChannel;
    amount: number;
    reconciled: boolean;
    notes?: string | null;
  }
): Promise<FinanceTransaction> {
  const cleanAmount = Math.round(Math.max(0, input.amount) * 100) / 100;

  if (getDatabaseMode() === "mysql") {
    const pool = await ensureFinanceTable();
    await pool.query(
      `UPDATE finance_transactions
       SET txn_date = ?, type = ?, category = ?, description = ?, reference = ?,
           payment_channel = ?, amount = ?, reconciled = ?, notes = ?
       WHERE id = ?`,
      [
        input.date.slice(0, 10),
        input.type,
        input.category,
        input.description.trim(),
        input.reference.trim(),
        input.paymentChannel,
        cleanAmount,
        input.reconciled ? 1 : 0,
        input.notes?.trim() || null,
        id,
      ]
    );
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT * FROM finance_transactions WHERE id = ? LIMIT 1",
      [id]
    );
    if (rows.length === 0) throw new Error(`Transaction not found: ${id}`);
    const r = rows[0];
    return {
      id: Number(r.id),
      date: normalizeDateStr(r.txn_date),
      type: String(r.type) as FinanceEntryType,
      category: String(r.category) as FinanceCategory,
      description: String(r.description),
      reference: String(r.reference || ""),
      paymentChannel: String(r.payment_channel || "Bank Transfer") as FinanceChannel,
      amount: Number(r.amount),
      reconciled: Number(r.reconciled) === 1,
      notes: r.notes ? String(r.notes) : null,
      createdAt: toIso(r.created_at),
    };
  }

  const local = await readLocalFinance();
  const txn = local.transactions.find((t) => t.id === id);
  if (!txn) throw new Error(`Transaction not found: ${id}`);
  txn.date = input.date.slice(0, 10);
  txn.type = input.type;
  txn.category = input.category;
  txn.description = input.description.trim();
  txn.reference = input.reference.trim();
  txn.paymentChannel = input.paymentChannel;
  txn.amount = cleanAmount;
  txn.reconciled = input.reconciled;
  txn.notes = input.notes?.trim() || null;
  await writeLocalFinance(local);
  return txn;
}

export async function toggleFinanceReconciled(
  id: number,
  reconciled: boolean
): Promise<FinanceTransaction> {
  if (getDatabaseMode() === "mysql") {
    const pool = await ensureFinanceTable();
    await pool.query(
      "UPDATE finance_transactions SET reconciled = ? WHERE id = ?",
      [reconciled ? 1 : 0, id]
    );
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT * FROM finance_transactions WHERE id = ? LIMIT 1",
      [id]
    );
    if (rows.length === 0) throw new Error(`Transaction not found: ${id}`);
    const r = rows[0];
    return {
      id: Number(r.id),
      date: normalizeDateStr(r.txn_date),
      type: String(r.type) as FinanceEntryType,
      category: String(r.category) as FinanceCategory,
      description: String(r.description),
      reference: String(r.reference || ""),
      paymentChannel: String(r.payment_channel || "Bank Transfer") as FinanceChannel,
      amount: Number(r.amount),
      reconciled: Number(r.reconciled) === 1,
      notes: r.notes ? String(r.notes) : null,
      createdAt: toIso(r.created_at),
    };
  }

  const local = await readLocalFinance();
  const txn = local.transactions.find((t) => t.id === id);
  if (!txn) throw new Error(`Transaction not found: ${id}`);
  txn.reconciled = reconciled;
  await writeLocalFinance(local);
  return txn;
}

export async function deleteFinanceTransaction(id: number): Promise<void> {
  if (getDatabaseMode() === "mysql") {
    const pool = await ensureFinanceTable();
    await pool.query("DELETE FROM finance_transactions WHERE id = ?", [id]);
    return;
  }

  const local = await readLocalFinance();
  local.transactions = local.transactions.filter((t) => t.id !== id);
  await writeLocalFinance(local);
}

export async function buildFinanceDashboard(
  periodDays: number
): Promise<FinanceDashboardData> {
  const [store, allTxns] = await Promise.all([
    readStore(),
    listFinanceTransactions(),
  ]);

  const now = new Date();
  const fromDate =
    periodDays > 0
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - periodDays)
      : null;

  const orders = fromDate
    ? store.orders.filter((o) => new Date(o.createdAt) >= fromDate)
    : store.orders;

  const transactions = fromDate
    ? allTxns.filter((t) => new Date(`${t.date}T00:00:00`) >= fromDate)
    : allTxns;

  let orderRevenue = 0;
  let grossOrderProfit = 0;
  let orderDiscounts = 0;
  let orderDeliveryDeductions = 0;
  let orderGatewayFees = 0;
  let orderNetProfit = 0;
  let pendingCodAmount = 0;
  let pendingMintpayAmount = 0;
  let pendingKokoAmount = 0;
  let pendingCodProfit = 0;
  let pendingMintpayProfit = 0;
  let pendingKokoProfit = 0;

  const channelMap = new Map<PaymentMethod, ChannelBreakdownRow>();
  for (const pm of PAYMENT_METHODS) {
    channelMap.set(pm.value, {
      method: pm.value,
      label: pm.shortLabel,
      feePercentLabel: pm.feePercentLabel,
      ordersCount: 0,
      grossAmount: 0,
      gatewayFees: 0,
      netAfterFee: 0,
    });
  }

  for (const o of orders) {
    const isLostOrder =
      o.orderStatus === "RETURNED" ||
      o.orderStatus === "CANCELLED" ||
      o.orderStatus === "FAILED";
    const cfg = getPaymentMethodConfig(o.paymentMethod);

    if (isLostOrder) {
      // Returned, cancelled, or failed order: no revenue, no pending payout; courier charge is a realized loss
      orderNetProfit += o.netProfit; // negative (-deliveryCharge)
      continue;
    }

    const orderTotal = Math.max(
      0,
      o.totalSellingPrice - o.discount + o.deliveryCharge
    );
    const fee = o.paymentGatewayFee ?? 0;
    const netReceivable = Math.max(0, orderTotal - fee);

    orderRevenue += o.totalSellingPrice;
    grossOrderProfit += o.grossProfit;
    orderDiscounts += o.discount;
    orderDeliveryDeductions += Math.max(0, o.deliveryCharge - 400);
    orderGatewayFees += fee;
    orderNetProfit += o.netProfit;

    const row = channelMap.get(cfg.value);
    if (row) {
      row.ordersCount += 1;
      row.grossAmount += orderTotal;
      row.gatewayFees += fee;
      row.netAfterFee += netReceivable;
    }

    if (cfg.value === "cod" && !o.payoutCompleted) {
      const adv = Math.max(0, o.advancePayment || 0);
      const pendingCodForOrder = Math.max(
        0,
        Number.isFinite(o.codValue) ? o.codValue : orderTotal - adv
      );
      pendingCodAmount += pendingCodForOrder;
      const unpaidRatio =
        orderTotal > 0 ? Math.min(1, pendingCodForOrder / orderTotal) : 1;
      pendingCodProfit += o.netProfit * unpaidRatio;
    } else if (cfg.value === "mintpay" && !o.payoutCompleted) {
      pendingMintpayAmount += netReceivable;
      pendingMintpayProfit += o.netProfit;
    } else if (cfg.value === "koko" && !o.payoutCompleted) {
      pendingKokoAmount += netReceivable;
      pendingKokoProfit += o.netProfit;
    }
  }

  let otherIncome = 0;
  let operatingExpenses = 0;
  let unreconciledCount = 0;
  let unreconciledAmount = 0;
  const expCatMap = new Map<string, number>();

  for (const t of transactions) {
    if (t.type === "income") {
      otherIncome += t.amount;
    } else {
      operatingExpenses += t.amount;
      expCatMap.set(t.category, (expCatMap.get(t.category) ?? 0) + t.amount);
    }
    if (!t.reconciled) {
      unreconciledCount += 1;
      unreconciledAmount += t.amount;
    }
  }

  const finalNetProfit = orderNetProfit + otherIncome - operatingExpenses;
  const totalTopLine = orderRevenue + otherIncome;
  const netMarginPct =
    totalTopLine > 0 ? Math.round((finalNetProfit / totalTopLine) * 100) : 0;

  const round2 = (n: number) => Math.round(n * 100) / 100;

  const ACCOUNT_META: Record<string, { code: string; name: string }> = {
    order_sales: { code: "4000", name: "Sales Revenue" },
    wholesale_income: { code: "4100", name: "Wholesale / B2B Revenue" },
    cod_settlement: { code: "1010", name: "COD Remittance" },
    gateway_payout: { code: "1020", name: "Gateway Settlement" },
    fabric_raw_materials: { code: "5100", name: "Fabric & Raw Materials" },
    tailoring_labor: { code: "5200", name: "Tailoring & Stitching" },
    packaging: { code: "5250", name: "Packaging & Polybags" },
    gateway_fee: { code: "5300", name: "Payment Gateway Fees" },
    courier_delivery: { code: "5350", name: "Courier & Delivery" },
    marketing_ads: { code: "5400", name: "Marketing & Ads" },
    rent_utilities: { code: "5500", name: "Rent & Utilities" },
    salaries: { code: "5600", name: "Staff Salaries" },
    equipment_maintenance: { code: "5700", name: "Equipment Maintenance" },
    other: { code: "5900", name: "General / Other" },
  };

  // Build unified chronological Main Ledger (Orders + Manual Ledger Transactions)
  const rawLedger: Array<Omit<MainLedgerRow, "runningBalance"> & { sortTs: string }> = [];

  for (const o of orders) {
    const cfg = getPaymentMethodConfig(o.paymentMethod);
    const isLostOrder =
      o.orderStatus === "RETURNED" ||
      o.orderStatus === "CANCELLED" ||
      o.orderStatus === "FAILED";
    const ref = o.orderNo || o.waybillNo || `#${o.id}`;
    const dateStr = o.createdAt.slice(0, 10);

    if (isLostOrder) {
      const lostCourier = Math.max(0, o.deliveryCharge || 0);
      if (lostCourier > 0) {
        const statusWord =
          o.orderStatus === "FAILED"
            ? "Failed COD"
            : o.orderStatus === "RETURNED"
              ? "Returned"
              : "Cancelled";
        rawLedger.push({
          rowKey: `ord-loss-${o.id}`,
          source: "order",
          orderId: o.id,
          date: dateStr,
          sortTs: o.createdAt,
          accountCode: ACCOUNT_META.courier_delivery.code,
          accountName: `Courier Loss (${statusWord})`,
          category: "courier_delivery",
          description: `${statusWord} Order ${ref} - Lost Courier Charge (${o.customerName})`,
          reference: ref,
          paymentChannel: cfg.shortLabel,
          paymentMethod: cfg.value,
          debit: round2(lostCourier),
          credit: 0,
          reconciled: true,
          notes: null,
        });
      }
      continue;
    }

    const isPendingPayout =
      (cfg.value === "cod" || cfg.value === "mintpay" || cfg.value === "koko") &&
      !o.payoutCompleted;
    const isBankTransfer = cfg.value === "bank_transfer";
    const orderTotal = Math.max(
      0,
      o.totalSellingPrice - o.discount + o.deliveryCharge
    );

    const advPaid =
      cfg.value === "cod"
        ? Math.min(orderTotal, Math.max(0, o.advancePayment || 0))
        : 0;
    const remainingOrderCredit = Math.max(0, orderTotal - advPaid);

    if (advPaid > 0) {
      rawLedger.push({
        rowKey: `ord-adv-${o.id}`,
        source: "order",
        orderId: o.id,
        date: dateStr,
        sortTs: o.createdAt,
        accountCode: "1000",
        accountName: "Advance Payment Received",
        category: "order_sales",
        description: `Advance Payment - Order ${ref} - ${o.customerName} (${o.district})`,
        reference: ref,
        paymentChannel: "Advance Paid",
        paymentMethod: cfg.value,
        debit: 0,
        credit: round2(advPaid),
        reconciled: true,
        notes: null,
      });
    }

    if (remainingOrderCredit > 0 || advPaid === 0) {
      rawLedger.push({
        rowKey: `ord-rev-${o.id}`,
        source: "order",
        orderId: o.id,
        date: dateStr,
        sortTs: advPaid > 0 ? `${o.createdAt}-a` : o.createdAt,
        accountCode: isBankTransfer ? "1000" : ACCOUNT_META.order_sales.code,
        accountName: isBankTransfer
          ? "Bank Transfer - Full Total"
          : advPaid > 0
            ? "Sales Revenue (COD Balance)"
            : ACCOUNT_META.order_sales.name,
        category: "order_sales",
        description: isBankTransfer
          ? `Bank Transfer Order ${ref} (Full Total) - ${o.customerName} (${o.district})`
          : advPaid > 0
            ? `Order ${ref} (COD Balance after LKR ${advPaid} Advance) - ${o.customerName} (${o.district})`
            : `Order ${ref} - ${o.customerName} (${o.district})`,
        reference: ref,
        paymentChannel: cfg.shortLabel,
        paymentMethod: cfg.value,
        debit: 0,
        credit: round2(remainingOrderCredit),
        reconciled: !isPendingPayout,
        notes: null,
      });
    }

    if ((o.paymentGatewayFee ?? 0) > 0) {
      rawLedger.push({
        rowKey: `ord-fee-${o.id}`,
        source: "order",
        orderId: o.id,
        date: dateStr,
        sortTs: `${o.createdAt}-z`,
        accountCode: ACCOUNT_META.gateway_fee.code,
        accountName: ACCOUNT_META.gateway_fee.name,
        category: "gateway_fee",
        description: `${cfg.shortLabel} Fee (${cfg.feePercentLabel}) - Order ${ref}`,
        reference: ref,
        paymentChannel: cfg.shortLabel,
        paymentMethod: cfg.value,
        debit: round2(o.paymentGatewayFee ?? 0),
        credit: 0,
        reconciled: !isPendingPayout,
        notes: null,
      });
    }
  }

  for (const t of transactions) {
    const acct = ACCOUNT_META[t.category] ?? ACCOUNT_META.other;
    rawLedger.push({
      rowKey: `txn-${t.id}`,
      source: "manual",
      transactionId: t.id,
      date: t.date,
      sortTs: `${t.date}T12:00:00.000Z-${String(t.id).padStart(8, "0")}`,
      accountCode: acct.code,
      accountName: acct.name,
      category: t.category,
      description: t.description,
      reference: t.reference || `GL-${t.id}`,
      paymentChannel: t.paymentChannel,
      debit: t.type === "expense" ? round2(t.amount) : 0,
      credit: t.type === "income" ? round2(t.amount) : 0,
      reconciled: t.reconciled,
      notes: t.notes ?? null,
    });
  }

  // Sort oldest -> newest to compute accurate running balance, then return newest first
  rawLedger.sort((a, b) => a.sortTs.localeCompare(b.sortTs));

  let running = 0;
  let totalCredits = 0;
  let totalDebits = 0;
  const computedLedger: MainLedgerRow[] = rawLedger.map((row) => {
    totalCredits += row.credit;
    totalDebits += row.debit;
    running = round2(running + row.credit - row.debit);
    const { sortTs: _unused, ...rest } = row;
    void _unused;
    return {
      ...rest,
      runningBalance: running,
    };
  });

  const mainLedger = computedLedger.reverse();
  const totalPendingPayouts =
    pendingCodAmount + pendingMintpayAmount + pendingKokoAmount;
  const settledClosingBalance = running - totalPendingPayouts;
  const settledNetProfit =
    finalNetProfit -
    pendingCodProfit -
    pendingMintpayProfit -
    pendingKokoProfit;

  const activeCodOrders: ActiveCodOrderOption[] = store.orders
    .filter(
      (o) =>
        getPaymentMethodConfig(o.paymentMethod).value === "cod" &&
        o.orderStatus === "ACTIVE"
    )
    .map((o) => {
      const adv = Math.max(0, o.advancePayment || 0);
      const grossCod = Math.max(
        0,
        Number.isFinite(o.codValue)
          ? o.codValue
          : o.totalSellingPrice - o.discount + o.deliveryCharge - adv
      );
      const isDelivered = isCourierDeliveredStatus(o.curfoxLastStatus);
      return {
        id: o.id,
        orderNo: o.orderNo ?? null,
        waybillNo: o.waybillNo,
        customerName: o.customerName,
        district: o.district,
        createdAt: o.createdAt,
        codValue: grossCod,
        deliveryCharge: o.deliveryCharge,
        payoutCompleted: Boolean(o.payoutCompleted),
        curfoxSyncStatus: o.curfoxSyncStatus,
        curfoxLastStatus: o.curfoxLastStatus ?? null,
        isDelivered,
        netBankPayout: round2(Math.max(0, grossCod - (o.deliveryCharge || 0))),
      };
    })
    .sort((a, b) => Number(b.isDelivered) - Number(a.isDelivered) || b.id - a.id);

  const codPayoutForecast = calculateCodPayoutForecast(store.orders, now);

  return {
    periodDays,
    pnl: {
      ordersCount: orders.length,
      orderRevenue: round2(orderRevenue),
      grossOrderProfit: round2(grossOrderProfit),
      orderDiscounts: round2(orderDiscounts),
      orderDeliveryDeductions: round2(orderDeliveryDeductions),
      orderGatewayFees: round2(orderGatewayFees),
      orderNetProfit: round2(orderNetProfit),
      otherIncome: round2(otherIncome),
      operatingExpenses: round2(operatingExpenses),
      finalNetProfit: round2(finalNetProfit),
      settledNetProfit: round2(settledNetProfit),
      pendingCodProfit: round2(pendingCodProfit),
      pendingMintpayProfit: round2(pendingMintpayProfit),
      pendingKokoProfit: round2(pendingKokoProfit),
      netMarginPct,
      unreconciledCount,
      unreconciledAmount: round2(unreconciledAmount),
    },
    byPaymentChannel: Array.from(channelMap.values()).map((r) => ({
      ...r,
      grossAmount: round2(r.grossAmount),
      gatewayFees: round2(r.gatewayFees),
      netAfterFee: round2(r.netAfterFee),
    })),
    expensesByCategory: Array.from(expCatMap.entries())
      .map(([category, amount]) => ({ category, amount: round2(amount) }))
      .sort((a, b) => b.amount - a.amount),
    transactions,
    mainLedger,
    activeCodOrders,
    codPayoutForecast,
    ledgerTotals: {
      totalCredits: round2(totalCredits),
      totalDebits: round2(totalDebits),
      closingBalance: round2(running),
      pendingCodAmount: round2(pendingCodAmount),
      pendingMintpayAmount: round2(pendingMintpayAmount),
      pendingKokoAmount: round2(pendingKokoAmount),
      totalPendingPayouts: round2(totalPendingPayouts),
      settledClosingBalance: round2(settledClosingBalance),
    },
  };
}
