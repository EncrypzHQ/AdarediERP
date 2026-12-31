import { COMMON_SRI_LANKA_CITIES } from "@/lib/format";
import { calculateOrderTotals } from "@/server/pricing";
import { mutateStore, readStore } from "@/server/db";
import type {
  CurfoxCity,
  CurfoxTrackingEvent,
  CustomerOrder,
} from "@/server/types";

function stripQuotes(val?: string): string {
  const s = (val || "").trim();
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1);
  }
  return s;
}

export function getCurfoxConfig() {
  const enabled = (process.env.CURFOX_ENABLED ?? "true").toLowerCase() !== "false";
  const apiBaseUrl = stripQuotes(process.env.CURFOX_API_BASE_URL) || "https://v1.api.curfox.com";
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
  });

  if (res.status === 401 && options.auth) {
    cachedToken = null;
    const token = await getToken();
    headers.Authorization = `Bearer ${token}`;
    const retry = await fetch(`${baseUrl}${endpoint}`, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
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

async function fetchDeliveryChargeByWaybill(
  waybillNo: string
): Promise<number | null> {
  const cfg = getCurfoxConfig();
  if (!cfg.configured) return null;
  try {
    const data = await curfoxFetch(
      cfg.listsApiBaseUrl,
      `/merchant/order?filter[waybill_number]=${encodeURIComponent(waybillNo)}&noPagination=1`,
      { auth: true }
    );
    const arr = Array.isArray(data.data) ? data.data : [];
    const first = arr[0] as Record<string, unknown> | undefined;
    if (first && first.delivery_charge !== undefined && first.delivery_charge !== null) {
      const n = Number(first.delivery_charge);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function syncOrderToCurfox(orderId: number): Promise<CustomerOrder> {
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

  try {
    const cities = await searchCurfoxCities(existing.nearestCity);
    const matched =
      cities.find((c) => c.name.toLowerCase() === existing.nearestCity.toLowerCase()) ??
      cities[0];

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

    const res = await curfoxFetch(cfg.apiBaseUrl, "/api/public/merchant/order/single", {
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
    });

    const created = Array.isArray(res.data) ? res.data.map(String) : [];
    const charge = await fetchDeliveryChargeByWaybill(existing.waybillNo);

    return mutateStore((s) => {
      const ord = s.orders.find((o) => o.id === orderId);
      if (!ord) throw new Error(`Order not found: ${orderId}`);
      ord.curfoxSyncStatus = "SYNCED";
      ord.curfoxSyncedAt = new Date().toISOString();
      let msg = created.length
        ? `Synced: ${created.join(", ")}`
        : "Synced to Royal Express";
      if (charge !== null) {
        ord.deliveryCharge = charge;
        const totals = calculateOrderTotals(
          ord.items,
          ord.discount,
          charge,
          ord.paymentMethod,
          ord.orderStatus
        );
        ord.paymentGatewayFee = totals.paymentGatewayFee;
        ord.netProfit = totals.netProfit;
        msg += ` | Delivery charge from Royal Express: LKR ${charge}`;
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
    throw new Error("Curfox is not configured. Set CURFOX_* variables in .env.local");
  }
  if (ord.curfoxSyncStatus !== "SYNCED") {
    throw new Error("Order is not synced to Royal Express yet");
  }

  const res = await curfoxFetch(
    cfg.apiBaseUrl,
    `/api/public/merchant/order/tracking-info?waybill_number=${encodeURIComponent(ord.waybillNo)}`,
    { auth: true }
  );

  const arr = Array.isArray(res.data) ? res.data : [];
  const events: CurfoxTrackingEvent[] = arr.map((n: Record<string, unknown>) => {
    const status = n.status as Record<string, unknown> | undefined;
    const user = n.user as Record<string, unknown> | undefined;
    return {
      statusName: String(status?.name ?? "—"),
      dateTime: typeof n.date_time === "string" ? n.date_time : null,
      dateTimeAgo: String(n.date_time_ago ?? ""),
      userName: `${String(user?.first_name ?? "")} ${String(user?.last_name ?? "")}`.trim(),
    };
  });

  const charge = await fetchDeliveryChargeByWaybill(ord.waybillNo);

  await mutateStore((s) => {
    const target = s.orders.find((o) => o.id === orderId);
    if (!target) return;
    if (events.length > 0) {
      target.curfoxLastStatus = events[0].statusName;
      if (/return|rto/i.test(events[0].statusName)) {
        target.orderStatus = "RETURNED";
      } else if (/cancel/i.test(events[0].statusName)) {
        target.orderStatus = "CANCELLED";
      }
    }
    if (charge !== null) {
      target.deliveryCharge = charge;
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
