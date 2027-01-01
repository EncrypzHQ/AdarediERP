import { mutateStore, readStore } from "@/server/db";
import type { CustomerOrder } from "@/server/types";

function stripQuotes(val?: string): string {
  const s = (val || "").trim();
  if (
    (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) ||
    (s.length >= 2 && s.startsWith("'") && s.endsWith("'"))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

export function getTextLkConfig() {
  const enabled =
    (process.env.TEXTLK_ENABLED ?? "true").toLowerCase() !== "false";
  const apiV3BaseUrl = (
    stripQuotes(process.env.TEXTLK_API_V3_URL) ||
    "https://app.text.lk/api/v3"
  ).replace(/\/+$/, "");
  const httpApiBaseUrl = (
    stripQuotes(process.env.TEXTLK_HTTP_API_URL) ||
    "https://app.text.lk/api/http"
  ).replace(/\/+$/, "");
  const apiToken = stripQuotes(process.env.TEXTLK_API_TOKEN);
  const senderId = stripQuotes(process.env.TEXTLK_SENDER_ID) || "ADAREDI.COM";
  const sendOnShipped =
    (process.env.TEXTLK_SEND_ON_SHIPPED ?? "false").toLowerCase() === "true";

  return {
    enabled,
    apiV3BaseUrl,
    httpApiBaseUrl,
    apiToken,
    senderId,
    sendOnShipped,
    configured: enabled && Boolean(apiToken) && Boolean(senderId),
  };
}

/**
 * Normalizes Sri Lankan phone numbers into Text.lk international format (e.g. 94771234567).
 */
export function normalizeTextLkRecipient(rawPhone: string): string | null {
  const digits = (rawPhone || "").replace(/[^\d]/g, "");
  if (!digits) return null;

  if (digits.startsWith("0094") && digits.length === 13) {
    return digits.slice(2);
  }
  if (digits.startsWith("94") && digits.length === 11) {
    return digits;
  }
  if (digits.startsWith("0") && digits.length === 10) {
    return `94${digits.slice(1)}`;
  }
  if (digits.startsWith("7") && digits.length === 9) {
    return `94${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

function extractGreetingName(fullName: string): string {
  const parts = (fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "Customer";

  // Skip leading initials like "D.P.V" or "K.A." to greet by actual name
  const nonInitial = parts.find(
    (p) => !p.includes(".") && p.replace(/[^A-Za-z]/g, "").length > 2
  );
  return (nonInitial || parts[0]).slice(0, 24);
}

function formatPlainLkr(amount: number): string {
  const rounded = Math.round(Math.max(0, amount));
  return `LKR ${rounded.toLocaleString("en-US")}`;
}

export function buildOrderShippedSmsText(
  order: Pick<
    CustomerOrder,
    "id" | "orderNo" | "waybillNo" | "customerName" | "codValue"
  >
): string {
  const name = extractGreetingName(order.customerName);
  const orderRef = (order.orderNo || `#${order.id}`).trim();
  const waybill = (order.waybillNo || "").trim();
  const cod = Math.round(Math.max(0, order.codValue || 0));

  if (waybill && cod > 0) {
    return `Hi ${name}! Your ADAREDI.COM order ${orderRef} has been shipped via Royal Express (Waybill: ${waybill}). COD: ${formatPlainLkr(cod)}. Thank you!`;
  }
  if (waybill) {
    return `Hi ${name}! Your ADAREDI.COM order ${orderRef} has been shipped via Royal Express (Waybill: ${waybill}). Thank you for shopping with us!`;
  }
  if (cod > 0) {
    return `Hi ${name}! Your ADAREDI.COM order ${orderRef} has been shipped. COD: ${formatPlainLkr(cod)}. Please stay reachable for the courier. Thank you!`;
  }
  return `Hi ${name}! Your ADAREDI.COM order ${orderRef} has been shipped. Please stay reachable for the delivery rider. Thank you!`;
}

export async function sendTextLkSms(params: {
  recipient: string;
  message: string;
  senderId?: string;
}): Promise<{
  ok: boolean;
  recipient: string;
  uid?: string | null;
  providerMessage: string;
}> {
  const cfg = getTextLkConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      recipient: params.recipient,
      providerMessage:
        "Text.lk SMS is not configured. Set TEXTLK_API_TOKEN in .env.local.",
    };
  }

  const normalized = normalizeTextLkRecipient(params.recipient);
  if (!normalized) {
    return {
      ok: false,
      recipient: params.recipient,
      providerMessage: `Invalid customer phone number: "${params.recipient}"`,
    };
  }

  const senderId = (params.senderId || cfg.senderId).trim();
  const message = params.message.trim();
  if (!message) {
    return {
      ok: false,
      recipient: normalized,
      providerMessage: "SMS message body cannot be empty",
    };
  }

  // 1. Primary: OAuth 2.0 Bearer Token API v3 (https://app.text.lk/api/v3/sms/send)
  let shouldFallbackToHttp = false;
  try {
    const v3Res = await fetch(`${cfg.apiV3BaseUrl}/sms/send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        recipient: normalized,
        sender_id: senderId,
        type: "plain",
        message,
      }),
      cache: "no-store",
    });

    if ([404, 405, 502, 503, 504].includes(v3Res.status)) {
      shouldFallbackToHttp = true;
    } else {
      const json = (await v3Res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const status = String(json.status || "").toLowerCase();
      const dataObj = (json.data || {}) as Record<string, unknown>;
      const uid =
        typeof dataObj.uid === "string" ? dataObj.uid : null;

      if (v3Res.ok && status === "success") {
        return {
          ok: true,
          recipient: normalized,
          uid,
          providerMessage:
            typeof json.message === "string" && json.message.trim()
              ? json.message.trim()
              : `SMS sent to ${normalized}`,
        };
      }

      const errMsg =
        typeof json.message === "string" && json.message.trim()
          ? json.message.trim()
          : `Text.lk API v3 error (${v3Res.status})`;
      return {
        ok: false,
        recipient: normalized,
        providerMessage: errMsg,
      };
    }
  } catch {
    shouldFallbackToHttp = true;
  }

  // 2. Fallback: HTTP API Endpoint (https://app.text.lk/api/http/sms/send)
  if (shouldFallbackToHttp) {
    try {
      const httpRes = await fetch(`${cfg.httpApiBaseUrl}/sms/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          api_token: cfg.apiToken,
          recipient: normalized,
          sender_id: senderId,
          type: "plain",
          message,
        }),
        cache: "no-store",
      });

      const json = (await httpRes.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const status = String(json.status || "").toLowerCase();
      const dataObj = (json.data || {}) as Record<string, unknown>;
      const uid =
        typeof dataObj.uid === "string" ? dataObj.uid : null;

      if (httpRes.ok && status === "success") {
        return {
          ok: true,
          recipient: normalized,
          uid,
          providerMessage:
            typeof json.message === "string" && json.message.trim()
              ? json.message.trim()
              : `SMS sent to ${normalized}`,
        };
      }

      return {
        ok: false,
        recipient: normalized,
        providerMessage:
          typeof json.message === "string" && json.message.trim()
            ? json.message.trim()
            : `Text.lk HTTP API error (${httpRes.status})`,
      };
    } catch (err) {
      return {
        ok: false,
        recipient: normalized,
        providerMessage:
          err instanceof Error
            ? `Text.lk connection failed: ${err.message}`
            : "Text.lk connection failed",
      };
    }
  }

  return {
    ok: false,
    recipient: normalized,
    providerMessage: "Failed to send SMS via Text.lk",
  };
}

export async function sendOrderShippedSms(
  orderId: number,
  options?: { customMessage?: string }
): Promise<{
  order: CustomerOrder;
  smsSent: boolean;
  smsError?: string;
}> {
  const store = await readStore();
  const existing = store.orders.find((o) => o.id === orderId);
  if (!existing) {
    throw new Error(`NOT_FOUND:Order not found: ${orderId}`);
  }

  const text =
    options?.customMessage && options.customMessage.trim()
      ? options.customMessage.trim()
      : buildOrderShippedSmsText(existing);

  const result = await sendTextLkSms({
    recipient: existing.primaryPhone,
    message: text,
  });

  const nowIso = new Date().toISOString();
  const summary = result.ok
    ? `Sent to ${result.recipient}${result.uid ? ` (UID: ${result.uid})` : ""}`
    : result.providerMessage;

  const updated = await mutateStore((s) => {
    const ord = s.orders.find((o) => o.id === orderId);
    if (!ord) throw new Error(`NOT_FOUND:Order not found: ${orderId}`);
    ord.shippedSmsStatus = result.ok ? "SENT" : "FAILED";
    if (result.ok) {
      ord.shippedSmsSentAt = nowIso;
    }
    ord.shippedSmsMessage = summary.slice(0, 500);
    return ord;
  });

  return {
    order: updated,
    smsSent: result.ok,
    smsError: result.ok ? undefined : result.providerMessage,
  };
}
