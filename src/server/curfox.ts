import { COMMON_SRI_LANKA_CITIES } from "@/lib/format";
import { calculateOrderTotals } from "@/server/pricing";
import { mutateStore, readStore } from "@/server/db";
import type {
  CurfoxCity,
  CurfoxTrackingEvent,
  CustomerOrder,
} from "@/server/types";

declare global {
  // eslint-disable-next-line no-var
  var __adarediCurfoxStatusSyncPromise:
    | Promise<{
        configured: boolean;
        checkedCount: number;
        updatedCount: number;
      }>
    | undefined;
  // eslint-disable-next-line no-var
  var __adarediLastCurfoxStatusSyncAt: number | undefined;
}

export interface CurfoxOrderSnapshot {
  waybillNo: string;
  statusName: string | null;
  deliveryCharge: number | null;
  updatedAt: string | null;
  destinationWarehouse: string | null;
}

function stripQuotes(val?: string): string {
  const s = (val || "").trim();
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1);
  }
  return s;
}

export function getCurfoxConfig() {
  const enabled = (process.env.CURFOX_ENABLED ?? "true").toLowerCase() !== "false";
  const apiBaseUrl =
    stripQuotes(process.env.CURFOX_API_BASE_URL) || "https://v1.api.curfox.com";
  const listsApiBaseUrl =
    stripQuotes(process.env.CURFOX_LISTS_API_BASE_URL) ||
    "https://v2-lists.api.curfox.com/api";
  const tenant = stripQuotes(process.env.CURFOX_TENANT) || "royalexpress";
  const email = stripQuotes(process.env.CURFOX_EMAIL);
  const password = stripQuotes(process.env.CURFOX_PASSWORD);
  const merchantBusinessId = stripQuotes(process.env.CURFOX_MERCHANT_BUSINESS_ID);
  const originCityName = stripQuotes(process.env.CURFOX_ORIGIN_CITY_NAME);
  const originStateName = stripQuotes(process.env.CURFOX_ORIGIN_STATE_NAME);
  const autoSyncOnCreate =
    (process.env.CURFOX_AUTO_SYNC ?? "true").toLowerCase() !== "false";

  const configured =
    enabled &&
    Boolean(tenant) &&
    Boolean(email) &&
    Boolean(password) &&
    Boolean(merchantBusinessId) &&
    Boolean(originCityName) &&
    Boolean(originStateName);

  return {
    enabled,
    apiBaseUrl,
    listsApiBaseUrl,
    tenant,
    email,
    password,
    merchantBusinessId,
    originCityName,
    originStateName,
    autoSyncOnCreate,
    configured,
  };
}

let cachedToken: string | null = null;

async function curfoxFetch(
  baseUrl: string,
  endpoint: string,
  options: { method?: string; body?: unknown; auth?: boolean } = {}
): Promise<Record<string, unknown>> {
  const cfg = getCurfoxConfig();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-tenant": cfg.tenant,
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.auth) {
    const token = await getToken();
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  if (res.status === 401 && options.auth) {
    cachedToken = null;
    const token = await getToken();
    headers.Authorization = `Bearer ${token}`;
    const retry = await fetch(`${baseUrl}${endpoint}`, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
    if (!retry.ok) {
      throw new Error(`Curfox API error (${retry.status}): ${await retry.text()}`);
    }
    return (await retry.json()) as Record<string, unknown>;
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Curfox API error (${res.status}): ${text.slice(0, 300)}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

async function getToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  const cfg = getCurfoxConfig();
  const data = await curfoxFetch(cfg.apiBaseUrl, "/api/public/merchant/login", {
    method: "POST",
    body: { email: cfg.email, password: cfg.password },
    auth: false,
  });
  const token = typeof data.token === "string" ? data.token : "";
  if (!token) throw new Error("Curfox login failed: no token returned");
  cachedToken = token;
  return token;
}

export async function searchCurfoxCities(query: string): Promise<CurfoxCity[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const cfg = getCurfoxConfig();

  if (!cfg.configured) {
    const lower = q.toLowerCase();
    return COMMON_SRI_LANKA_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(lower) ||
        c.stateName.toLowerCase().includes(lower)
    ).slice(0, 15);
  }

  try {
    const data = await curfoxFetch(
      cfg.apiBaseUrl,
      `/api/public/merchant/city?noPagination=1&filter[name]=${encodeURIComponent(q)}`,
      { auth: true }
    );
    const arr = Array.isArray(data.data) ? data.data : [];
    return arr.slice(0, 15).map((n: Record<string, unknown>) => ({
      id: String(n.id ?? ""),
      name: String(n.name ?? ""),
      stateName: String(
        (n.state as Record<string, unknown> | undefined)?.name ?? ""
      ),
    }));
  } catch {
    return [];
  }
}

function parseCurfoxOrderRecord(
  record: Record<string, unknown> | undefined
): CurfoxOrderSnapshot | null {
  if (!record) return null;
  const waybillNo = String(record.waybill_number ?? "").trim();
  if (!waybillNo) return null;

  const statusObj = record.order_current_status as
    | Record<string, unknown>
    | undefined;
  const rawStatus =
    typeof statusObj?.name === "string" ? statusObj.name.trim() : "";
  const statusName = rawStatus || null;

  let deliveryCharge: number | null = null;
  if (
    record.delivery_charge !== undefined &&
    record.delivery_charge !== null
  ) {
    const n = Number(record.delivery_charge);
    if (Number.isFinite(n)) deliveryCharge = n;
  }

  const destWh = record.destination_warehouse as
    | Record<string, unknown>
    | undefined;
  const destinationWarehouse =
    typeof destWh?.name === "string" && destWh.name.trim()
      ? destWh.name.trim()
      : null;

  const updatedAt =
    typeof record.latest_status_updated_at === "string" &&
    record.latest_status_updated_at.trim()
      ? record.latest_status_updated_at.trim()
      : null;

  return {
    waybillNo,
    statusName,
    deliveryCharge,
    updatedAt,
    destinationWarehouse,
  };
}

export async function fetchCurfoxOrderSnapshot(
  waybillNo: string
): Promise<CurfoxOrderSnapshot | null> {
  const cfg = getCurfoxConfig();
  const clean = waybillNo.trim();
  if (!cfg.configured || !clean) return null;
  try {
    const data = await curfoxFetch(
      cfg.listsApiBaseUrl,
      `/merchant/order?filter[waybill_number]=${encodeURIComponent(clean)}&noPagination=1`,
      { auth: true }
    );
    const arr = Array.isArray(data.data) ? data.data : [];
    const first = arr[0] as Record<string, unknown> | undefined;
    return parseCurfoxOrderRecord(first);
  } catch {
    return null;
  }
}

function applySnapshotToOrder(
  target: CustomerOrder,
  snapshot: CurfoxOrderSnapshot
): boolean {
  let changed = false;

  if (target.curfoxSyncStatus !== "SYNCED") {
    target.curfoxSyncStatus = "SYNCED";
    if (!target.curfoxSyncedAt) {
      target.curfoxSyncedAt = new Date().toISOString();
    }
    changed = true;
  }

  if (snapshot.statusName && target.curfoxLastStatus !== snapshot.statusName) {
    target.curfoxLastStatus = snapshot.statusName;
    changed = true;

    if (
      /\breturn|\brto\b/i.test(snapshot.statusName) &&
      target.orderStatus !== "RETURNED"
    ) {
      target.orderStatus = "RETURNED";
    } else if (
      /\bcancel/i.test(snapshot.statusName) &&
      target.orderStatus !== "CANCELLED"
    ) {
      target.orderStatus = "CANCELLED";
    }
  }

  if (
    snapshot.deliveryCharge !== null &&
    target.deliveryCharge !== snapshot.deliveryCharge
  ) {
    target.deliveryCharge = snapshot.deliveryCharge;
    changed = true;
  }

  if (changed) {
    const totals = calculateOrderTotals(
      target.items,
      target.discount,
      target.deliveryCharge,
      target.paymentMethod,
      target.orderStatus
    );
    target.grossProfit = totals.grossProfit;
    target.paymentGatewayFee = totals.paymentGatewayFee;
    target.netProfit = totals.netProfit;

    const parts = [
      `Royal Express: ${target.curfoxLastStatus || "SYNCED"}`,
      snapshot.destinationWarehouse
        ? `Hub: ${snapshot.destinationWarehouse}`
        : null,
      snapshot.deliveryCharge !== null
        ? `Delivery: LKR ${snapshot.deliveryCharge}`
        : null,
      snapshot.updatedAt ? `Updated: ${snapshot.updatedAt}` : null,
    ].filter(Boolean);
    target.curfoxSyncMessage = parts.join(" • ").slice(0, 500);
  }

  return changed;
}

export async function syncAllCurfoxStatuses(options?: {
  force?: boolean;
}): Promise<{
  configured: boolean;
  checkedCount: number;
  updatedCount: number;
}> {
  const cfg = getCurfoxConfig();
  if (!cfg.configured) {
    return { configured: false, checkedCount: 0, updatedCount: 0 };
  }

  if (
    !options?.force &&
    globalThis.__adarediLastCurfoxStatusSyncAt &&
    Date.now() - globalThis.__adarediLastCurfoxStatusSyncAt < 45_000
  ) {
    return { configured: true, checkedCount: 0, updatedCount: 0 };
  }

  if (globalThis.__adarediCurfoxStatusSyncPromise) {
    return globalThis.__adarediCurfoxStatusSyncPromise;
  }

  const run = (async () => {
    const store = await readStore();
    const candidates = store.orders.filter(
      (o) => o.waybillNo && o.waybillNo.trim().length > 0
    );

    globalThis.__adarediLastCurfoxStatusSyncAt = Date.now();
    if (candidates.length === 0) {
      return { configured: true, checkedCount: 0, updatedCount: 0 };
    }

    // 1. Fetch latest 100 merchant orders from Royal Express in a single fast request
    const snapshotMap = new Map<string, CurfoxOrderSnapshot>();
    try {
      const bulkData = await curfoxFetch(
        cfg.listsApiBaseUrl,
        "/merchant/order?sort=-id&per_page=100&page=1",
        { auth: true }
      );
      const arr = Array.isArray(bulkData.data) ? bulkData.data : [];
      for (const item of arr) {
        const snap = parseCurfoxOrderRecord(item as Record<string, unknown>);
        if (snap) {
          snapshotMap.set(snap.waybillNo.toUpperCase(), snap);
        }
      }
    } catch {
      // Fallback to individual queries below if bulk endpoint fails
    }

    // 2. For any non-terminal order with a waybill not in the latest 100, query individually (up to 15 per run)
    const missing = candidates
      .filter((o) => {
        const key = o.waybillNo.trim().toUpperCase();
        if (snapshotMap.has(key)) return false;
        const last = (o.curfoxLastStatus || "").toUpperCase();
        const isTerminal =
          last.includes("DELIVERED") ||
          last.includes("RETURNED") ||
          last.includes("CANCELLED");
        return options?.force || !isTerminal;
      })
      .slice(0, 15);

    for (const ord of missing) {
      const snap = await fetchCurfoxOrderSnapshot(ord.waybillNo);
      if (snap) {
        snapshotMap.set(snap.waybillNo.toUpperCase(), snap);
      }
    }

    // 3. Apply updates only if any order changed
    let hasPotentialChanges = false;
    for (const ord of candidates) {
      const snap = snapshotMap.get(ord.waybillNo.trim().toUpperCase());
      if (!snap) continue;
      if (
        ord.curfoxSyncStatus !== "SYNCED" ||
        (snap.statusName && ord.curfoxLastStatus !== snap.statusName) ||
        (snap.deliveryCharge !== null &&
          ord.deliveryCharge !== snap.deliveryCharge)
      ) {
        hasPotentialChanges = true;
        break;
      }
    }

    if (!hasPotentialChanges) {
      return {
        configured: true,
        checkedCount: candidates.length,
        updatedCount: 0,
      };
    }

    const updatedCount = await mutateStore((s) => {
      let count = 0;
      for (const ord of s.orders) {
        if (!ord.waybillNo || !ord.waybillNo.trim()) continue;
        const snap = snapshotMap.get(ord.waybillNo.trim().toUpperCase());
        if (!snap) continue;
        if (applySnapshotToOrder(ord, snap)) {
          count++;
        }
      }
      return count;
    });

    return {
      configured: true,
      checkedCount: candidates.length,
      updatedCount,
    };
  })();

  globalThis.__adarediCurfoxStatusSyncPromise = run;
  try {
    return await run;
  } finally {
    globalThis.__adarediCurfoxStatusSyncPromise = undefined;
  }
}

export async function syncOrderToCurfox(
  orderId: number
): Promise<CustomerOrder> {
  const cfg = getCurfoxConfig();
  const store = await readStore();
  const existing = store.orders.find((o) => o.id === orderId);
  if (!existing) throw new Error(`Order not found: ${orderId}`);

  if (!existing.waybillNo || !existing.waybillNo.trim()) {
    throw new Error(
      "Royal Express Waybill ID is not assigned yet. Enter and save a Waybill ID first."
    );
  }

  if (!cfg.configured) {
    return mutateStore((s) => {
      const ord = s.orders.find((o) => o.id === orderId);
      if (!ord) throw new Error(`Order not found: ${orderId}`);
      ord.curfoxSyncStatus = "FAILED";
      ord.curfoxSyncMessage =
        "Royal Express (Curfox) is not configured. Set CURFOX_* variables in .env.local";
      return ord;
    });
  }

  // First check if this waybill already exists on Royal Express (e.g. created in portal or pushed earlier)
  const preExisting = await fetchCurfoxOrderSnapshot(existing.waybillNo);
  if (preExisting) {
    return mutateStore((s) => {
      const ord = s.orders.find((o) => o.id === orderId);
      if (!ord) throw new Error(`Order not found: ${orderId}`);
      applySnapshotToOrder(ord, preExisting);
      return ord;
    });
  }

  try {
    const cities = await searchCurfoxCities(existing.nearestCity);
    const matched =
      cities.find(
        (c) => c.name.toLowerCase() === existing.nearestCity.toLowerCase()
      ) ?? cities[0];

    const description = existing.items
      .map(
        (it) =>
          `${it.quantity}x ${it.bedsheetType} ${it.bedSize.replace(/_/g, " ")} — ${it.beddingDesign}`
      )
      .join("; ");

    const orderLine: Record<string, unknown> = {
      waybill_number: existing.waybillNo.trim(),
      order_no: existing.orderNo?.trim() || String(existing.id),
      customer_name: existing.customerName,
      customer_address: existing.address,
      customer_phone: existing.primaryPhone,
      ...(existing.secondaryPhone
        ? { customer_secondary_phone: existing.secondaryPhone }
        : {}),
      ...(matched
        ? {
            destination_city_id: matched.id,
            destination_city_name: matched.name,
            destination_state_name: matched.stateName,
          }
        : {
            destination_city_name: existing.nearestCity,
            destination_state_name: existing.district,
          }),
      cod: Math.round(existing.codValue),
      weight: existing.weight && existing.weight > 0 ? existing.weight : 1.0,
      description,
      remark: "ADAREDI.COM order",
    };

    const res = await curfoxFetch(
      cfg.apiBaseUrl,
      "/api/public/merchant/order/single",
      {
        method: "POST",
        auth: true,
        body: {
          general_data: {
            merchant_business_id: cfg.merchantBusinessId,
            origin_city_name: cfg.originCityName,
            origin_state_name: cfg.originStateName,
          },
          order_data: [orderLine],
        },
      }
    );

    const created = Array.isArray(res.data) ? res.data.map(String) : [];
    const snapshot = await fetchCurfoxOrderSnapshot(existing.waybillNo);

    return mutateStore((s) => {
      const ord = s.orders.find((o) => o.id === orderId);
      if (!ord) throw new Error(`Order not found: ${orderId}`);
      ord.curfoxSyncStatus = "SYNCED";
      ord.curfoxSyncedAt = new Date().toISOString();
      ord.curfoxLastStatus = snapshot?.statusName || "CONFIRMED";
      let msg = created.length
        ? `Synced: ${created.join(", ")}`
        : "Synced to Royal Express";
      if (snapshot?.statusName) {
        msg += ` • Status: ${snapshot.statusName}`;
      }
      if (snapshot && snapshot.deliveryCharge !== null) {
        ord.deliveryCharge = snapshot.deliveryCharge;
        const totals = calculateOrderTotals(
          ord.items,
          ord.discount,
          snapshot.deliveryCharge,
          ord.paymentMethod,
          ord.orderStatus
        );
        ord.paymentGatewayFee = totals.paymentGatewayFee;
        ord.netProfit = totals.netProfit;
        msg += ` • Delivery: LKR ${snapshot.deliveryCharge}`;
      }
      ord.curfoxSyncMessage = msg.slice(0, 500);
      return ord;
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Curfox sync failed";
    return mutateStore((s) => {
      const ord = s.orders.find((o) => o.id === orderId);
      if (!ord) throw new Error(`Order not found: ${orderId}`);
      ord.curfoxSyncStatus = "FAILED";
      ord.curfoxSyncMessage = message.slice(0, 500);
      return ord;
    });
  }
}

export async function fetchOrderTracking(
  orderId: number
): Promise<CurfoxTrackingEvent[]> {
  const cfg = getCurfoxConfig();
  const store = await readStore();
  const ord = store.orders.find((o) => o.id === orderId);
  if (!ord) throw new Error(`Order not found: ${orderId}`);

  if (!cfg.configured) {
    throw new Error(
      "Curfox is not configured. Set CURFOX_* variables in .env.local"
    );
  }
  if (!ord.waybillNo || !ord.waybillNo.trim()) {
    throw new Error(
      "Royal Express Waybill ID is not assigned yet. Enter a Waybill ID first."
    );
  }

  const [res, snapshot] = await Promise.all([
    curfoxFetch(
      cfg.apiBaseUrl,
      `/api/public/merchant/order/tracking-info?waybill_number=${encodeURIComponent(ord.waybillNo.trim())}`,
      { auth: true }
    ),
    fetchCurfoxOrderSnapshot(ord.waybillNo),
  ]);

  const arr = Array.isArray(res.data) ? res.data : [];
  const events: CurfoxTrackingEvent[] = arr.map((n: Record<string, unknown>) => {
    const status = n.status as Record<string, unknown> | undefined;
    const user = n.user as Record<string, unknown> | undefined;
    return {
      statusName: String(status?.name ?? "—"),
      dateTime: typeof n.date_time === "string" ? n.date_time : null,
      dateTimeAgo: String(n.date_time_ago ?? ""),
      userName:
        `${String(user?.first_name ?? "")} ${String(user?.last_name ?? "")}`.trim(),
    };
  });

  await mutateStore((s) => {
    const target = s.orders.find((o) => o.id === orderId);
    if (!target) return;
    if (snapshot) {
      applySnapshotToOrder(target, snapshot);
    }
    if (events.length > 0 && events[0].statusName !== "—") {
      target.curfoxSyncStatus = "SYNCED";
      if (!target.curfoxSyncedAt) {
        target.curfoxSyncedAt = new Date().toISOString();
      }
      target.curfoxLastStatus = events[0].statusName;
      if (/\breturn|\brto\b/i.test(events[0].statusName)) {
        target.orderStatus = "RETURNED";
      } else if (/\bcancel/i.test(events[0].statusName)) {
        target.orderStatus = "CANCELLED";
      }
    }
    const totals = calculateOrderTotals(
      target.items,
      target.discount,
      target.deliveryCharge,
      target.paymentMethod,
      target.orderStatus
    );
    target.grossProfit = totals.grossProfit;
    target.paymentGatewayFee = totals.paymentGatewayFee;
    target.netProfit = totals.netProfit;
  });

  return events;
}
