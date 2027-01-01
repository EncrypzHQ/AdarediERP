"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  PlusCircle,
  Search,
  Eye,
  Pencil,
  Trash2,
  Truck,
  RefreshCw,
  PackageCheck,
  Package,
  MessageSquare,
  Send,
} from "lucide-react";
import { formatDateTime, formatLKR } from "@/lib/format";
import { isPredictableCodPayoutOrder } from "@/lib/cod-payout";
import { getCurfoxStatusInfo } from "@/lib/curfox-status";
import { getPaymentMethodConfig } from "@/lib/payment";
import { Badge } from "@/components/ui/Badge";
import type { CustomerOrder } from "@/server/types";

export default function OrdersListPage() {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [search, setSearch] = useState("");
  const [syncFilter, setSyncFilter] = useState<string>("ALL");
  const [shipFilter, setShipFilter] = useState<"ALL" | "UNSHIPPED" | "SHIPPED">(
    "ALL"
  );
  const [updatingShipId, setUpdatingShipId] = useState<number | null>(null);
  const [sendingSmsId, setSendingSmsId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncingWebsite, setSyncingWebsite] = useState(false);
  const [syncingCurfox, setSyncingCurfox] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/orders");
      const data = await res.json();
      setOrders(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onSynced = () => {
      load();
    };
    window.addEventListener("adaredi:orders-synced", onSynced);
    return () => window.removeEventListener("adaredi:orders-synced", onSynced);
  }, [load]);

  const handleSyncWebsite = async () => {
    if (syncingWebsite) return;
    setSyncingWebsite(true);
    setSyncMessage(null);
    try {
      const res = await fetch("/api/orders/sync-storefront", {
        method: "POST",
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        await load();
        window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
        setSyncMessage(
          !json.storefrontLinked
            ? "No adaredi_orders table found in current database."
            : json.importedCount > 0
              ? `Imported ${json.importedCount} website order(s) from TiDB.`
              : `Up to date with website (${json.totalStorefrontOrders} storefront orders).`
        );
      } else {
        setSyncMessage(json.error || "Failed to sync website orders.");
      }
    } finally {
      setSyncingWebsite(false);
    }
  };

  const handleSyncCurfoxStatuses = async () => {
    if (syncingCurfox) return;
    setSyncingCurfox(true);
    setSyncMessage(null);
    try {
      const res = await fetch("/api/curfox/sync-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        await load();
        window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
        setSyncMessage(
          !json.configured
            ? "Royal Express (Curfox) credentials are not configured in .env.local."
            : json.checkedCount === 0
              ? "No orders have a Royal Express Waybill ID assigned yet."
              : json.updatedCount > 0
                ? `Synced Royal Express status (${json.updatedCount} updated across ${json.checkedCount} waybill(s)).`
                : `Royal Express statuses are up to date (${json.checkedCount} waybill(s) checked).`
        );
      } else {
        setSyncMessage(json.error || "Failed to sync Royal Express statuses.");
      }
    } finally {
      setSyncingCurfox(false);
    }
  };

  const handleToggleShipped = async (order: CustomerOrder) => {
    setUpdatingShipId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipped: !order.shipped }),
      });
      if (res.ok) {
        await load();
        window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
      }
    } finally {
      setUpdatingShipId(null);
    }
  };

  const handleSendShippedSms = async (order: CustomerOrder) => {
    if (sendingSmsId !== null) return;
    const ref = order.orderNo || order.waybillNo || `#${order.id}`;
    if (
      order.shippedSmsStatus === "SENT" &&
      !window.confirm(
        `Shipped SMS was already sent to ${order.customerName} (${order.primaryPhone}) for order ${ref}. Resend SMS?`
      )
    ) {
      return;
    }

    setSendingSmsId(order.id);
    setSyncMessage(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/sms/shipped`, {
        method: "POST",
      });
      const data = await res.json();
      await load();
      if (res.ok && data.smsSent) {
        setSyncMessage(
          `Shipped SMS sent for order ${ref} (${data.order?.shippedSmsMessage || order.primaryPhone}).`
        );
      } else {
        setSyncMessage(
          `Failed to send Shipped SMS for order ${ref}: ${data.smsError || data.error || "Check Text.lk configuration"}`
        );
      }
    } finally {
      setSendingSmsId(null);
    }
  };

  const handleDelete = async (order: CustomerOrder) => {
    const label = order.orderNo || order.waybillNo || `#${order.id}`;
    if (
      !window.confirm(
        `Delete order ${label} (${order.customerName})? This cannot be undone.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/orders/${order.id}`, { method: "DELETE" });
    if (res.ok) load();
  };

  const unshippedActiveOrders = orders.filter(
    (o) => (o.orderStatus || "ACTIVE") === "ACTIVE" && !o.shipped
  );
  const unshippedOrdersCount = unshippedActiveOrders.length;
  const unshippedBedsheetQty = unshippedActiveOrders.reduce(
    (sum, o) => sum + o.items.reduce((s, it) => s + it.quantity, 0),
    0
  );
  const unshippedPillowcaseQty = unshippedActiveOrders.reduce(
    (sum, o) => sum + o.items.reduce((s, it) => s + it.pillowcaseQuantity, 0),
    0
  );

  const q = search.trim().toLowerCase();
  const visible = orders.filter((o) => {
    if (syncFilter !== "ALL" && o.curfoxSyncStatus !== syncFilter) return false;
    if (shipFilter === "UNSHIPPED" && (o.shipped || (o.orderStatus || "ACTIVE") !== "ACTIVE")) {
      return false;
    }
    if (shipFilter === "SHIPPED" && !o.shipped) return false;
    if (!q) return true;
    return (
      (o.orderNo || "").toLowerCase().includes(q) ||
      (o.waybillNo || "").toLowerCase().includes(q) ||
      (o.curfoxLastStatus || "").toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.primaryPhone.toLowerCase().includes(q) ||
      o.nearestCity.toLowerCase().includes(q) ||
      o.district.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">All Orders</h1>
          <p className="text-xs text-muted mt-0.5">
            {orders.length} orders • Selling prices, net profits, and Royal Express (Curfox) status
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncCurfoxStatuses}
            disabled={syncingCurfox}
            className="erp-btn-secondary text-xs"
          >
            <Truck
              className={`w-3.5 h-3.5 ${syncingCurfox ? "animate-pulse text-sage" : ""}`}
            />
            {syncingCurfox ? "Syncing Courier..." : "Sync Royal Express"}
          </button>
          <button
            type="button"
            onClick={handleSyncWebsite}
            disabled={syncingWebsite}
            className="erp-btn-secondary text-xs"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${syncingWebsite ? "animate-spin text-sage" : ""}`}
            />
            {syncingWebsite ? "Syncing..." : "Sync Website Orders"}
          </button>
          <Link href="/orders/new" className="erp-btn-primary text-xs">
            <PlusCircle className="w-4 h-4" /> New Order
          </Link>
        </div>
      </div>

      {syncMessage && (
        <div className="px-4 py-2.5 rounded-xl bg-cream border border-sand text-xs text-ink flex items-center justify-between">
          <span>{syncMessage}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-muted hover:text-ink font-semibold ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Unshipped Dispatch Queue Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div
          onClick={() => setShipFilter(shipFilter === "UNSHIPPED" ? "ALL" : "UNSHIPPED")}
          className="erp-card p-4 flex items-center justify-between cursor-pointer hover:border-sage/50 transition"
        >
          <div>
            <div className="text-xs font-medium text-muted">
              Total Orders to Ship (Unshipped)
            </div>
            <div className="text-2xl font-bold text-ink mt-1">
              {unshippedOrdersCount} Orders
            </div>
            <div className="text-[11px] text-sage font-medium mt-0.5">
              {shipFilter === "UNSHIPPED"
                ? "Showing unshipped only - click to show all"
                : "Click to filter unshipped orders"}
            </div>
          </div>
          <span className="p-3 rounded-xl bg-amber-50 text-amber-700">
            <Package className="w-5 h-5" />
          </span>
        </div>

        <div className="erp-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-muted">
              Total Qty of Bedsheets to Send
            </div>
            <div className="text-2xl font-bold text-ink mt-1">
              {unshippedBedsheetQty} Bedsheets
            </div>
            <div className="text-[11px] text-muted mt-0.5">
              {unshippedPillowcaseQty > 0
                ? `+ ${unshippedPillowcaseQty} extra pillowcase(s) across ${unshippedOrdersCount} unshipped order(s)`
                : `Across ${unshippedOrdersCount} active unshipped order(s)`}
            </div>
          </div>
          <span className="p-3 rounded-xl bg-sage-light text-sage">
            <PackageCheck className="w-5 h-5" />
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="erp-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-stone absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order no, waybill, customer, phone, city, district..."
            className="erp-input pl-8 py-1.5 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-oat p-1 rounded-xl w-fit">
            {(["ALL", "UNSHIPPED", "SHIPPED"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setShipFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  shipFilter === st
                    ? "bg-sage text-white"
                    : "text-muted hover:text-ink"
                }`}
              >
                {st === "ALL"
                  ? "All Dispatch"
                  : st === "UNSHIPPED"
                    ? `To Ship (${unshippedOrdersCount})`
                    : "Shipped"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 bg-oat p-1 rounded-xl w-fit">
          {["ALL", "SYNCED", "NOT_SYNCED", "FAILED"].map((st) => (
            <button
              key={st}
              onClick={() => setSyncFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                syncFilter === st
                  ? "bg-sage text-white"
                  : "text-muted hover:text-ink"
              }`}
            >
              {st.replace("_", " ")}
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div className="erp-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-oat/70 border-b border-sand text-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Order No &amp; Waybill</th>
                <th className="px-4 py-3 font-semibold">Customer &amp; Location</th>
                <th className="px-4 py-3 font-semibold">Items</th>
                <th className="px-4 py-3 font-semibold">Royal Express</th>
                <th className="px-4 py-3 font-semibold text-right">Selling / COD</th>
                <th className="px-4 py-3 font-semibold text-right">Net Profit</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    Loading orders...
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    No matching orders found.
                  </td>
                </tr>
              ) : (
                visible.map((o) => (
                  <tr key={o.id} className="hover:bg-oat/40">
                    <td className="px-4 py-3">
                      <Link
                        href={`/orders/${o.id}`}
                        className="font-mono font-bold text-sage hover:underline"
                      >
                        {o.orderNo || o.waybillNo || `#${o.id}`}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {(o.orderStatus === "RETURNED" ||
                          o.orderStatus === "CANCELLED" ||
                          o.orderStatus === "FAILED") && (
                          <Badge tone="rose">{o.orderStatus}</Badge>
                        )}
                        {o.waybillNo ? (
                          o.orderNo ? (
                            <span className="font-mono text-ink font-semibold">
                              WB: {o.waybillNo}
                            </span>
                          ) : null
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold text-[10px]">
                            Waybill Pending
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">
                        {formatDateTime(o.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{o.customerName}</div>
                      <div className="text-muted">
                        {o.primaryPhone} • {o.nearestCity}, {o.district}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-0.5">
                        {o.items.map((it) => (
                          <div key={it.id} className="text-[11px] text-ink">
                            {it.quantity}× {it.bedsheetType}{" "}
                            {it.bedSize.replace("_", " ")} ({it.beddingDesign})
                            {it.pillowcaseQuantity > 0
                              ? ` +${it.pillowcaseQuantity} PC`
                              : ""}
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const cf = getCurfoxStatusInfo(o);
                        const isPredictable = isPredictableCodPayoutOrder(o);
                        return (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge tone={cf.tone}>
                                <Truck className="w-3 h-3 mr-1 shrink-0" />
                                {cf.label}
                              </Badge>
                              {isPredictable && (
                                <Badge tone="emerald">
                                  Predictable COD Payout
                                </Badge>
                              )}
                              {o.shipped ? (
                                <button
                                  type="button"
                                  disabled={updatingShipId === o.id}
                                  onClick={() => handleToggleShipped(o)}
                                  title="Click to unmark shipped"
                                >
                                  <Badge tone="emerald">
                                    <PackageCheck className="w-3 h-3 mr-1" />
                                    Shipped
                                  </Badge>
                                </button>
                              ) : (o.orderStatus || "ACTIVE") === "ACTIVE" ? (
                                <button
                                  type="button"
                                  disabled={updatingShipId === o.id}
                                  onClick={() => handleToggleShipped(o)}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sage text-white hover:bg-sage-dark disabled:opacity-50 transition"
                                >
                                  <PackageCheck className="w-3 h-3" />
                                  {updatingShipId === o.id
                                    ? "Saving..."
                                    : "Mark as Shipped"}
                                </button>
                              ) : null}
                              {o.shippedSmsStatus === "SENT" ? (
                                <>
                                  <Badge tone="blue">
                                    <MessageSquare className="w-3 h-3 mr-1" />
                                    SMS Sent
                                  </Badge>
                                  <button
                                    type="button"
                                    disabled={sendingSmsId === o.id}
                                    onClick={() => handleSendShippedSms(o)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border border-sand bg-cream hover:bg-oat text-muted hover:text-ink disabled:opacity-50 transition"
                                    title="Resend Shipped SMS to customer"
                                  >
                                    <Send className="w-2.5 h-2.5" />
                                    {sendingSmsId === o.id
                                      ? "Sending..."
                                      : "Resend SMS"}
                                  </button>
                                </>
                              ) : (o.orderStatus || "ACTIVE") === "ACTIVE" ? (
                                <>
                                  {o.shippedSmsStatus === "FAILED" && (
                                    <Badge tone="rose">
                                      <MessageSquare className="w-3 h-3 mr-1" />
                                      SMS Failed
                                    </Badge>
                                  )}
                                  <button
                                    type="button"
                                    disabled={sendingSmsId === o.id}
                                    onClick={() => handleSendShippedSms(o)}
                                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-sage/50 bg-sage-light/30 text-sage hover:bg-sage hover:text-white disabled:opacity-50 transition"
                                    title={`Send Shipped SMS to ${o.primaryPhone}`}
                                  >
                                    <Send className="w-3 h-3" />
                                    {sendingSmsId === o.id
                                      ? "Sending..."
                                      : o.shippedSmsStatus === "FAILED"
                                        ? "Retry Shipped SMS"
                                        : "Send Shipped SMS"}
                                  </button>
                                </>
                              ) : null}
                              {o.paymentMethod === "cod" &&
                                o.payoutCompleted && (
                                  <Badge tone="slate">Payout Settled</Badge>
                                )}
                            </div>
                            {o.waybillNo && (
                              <div className="text-[11px] font-mono text-muted">
                                {o.waybillNo}
                                {o.deliveryCharge > 0
                                  ? ` • ${formatLKR(o.deliveryCharge)}`
                                  : ""}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      <div className="font-bold text-ink">
                        {formatLKR(o.totalSellingPrice)}
                      </div>
                      <div className="text-[11px] text-muted">
                        {getPaymentMethodConfig(o.paymentMethod).shortLabel} • COD:{" "}
                        {formatLKR(o.codValue)}
                      </div>
                      {(o.advancePayment ?? 0) > 0 && (
                        <div className="text-[11px] text-sage font-semibold">
                          Adv Paid: {formatLKR(o.advancePayment)}
                        </div>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold ${
                        o.netProfit < 0 ? "text-terracotta" : "text-emerald-700"
                      }`}
                    >
                      {formatLKR(o.netProfit)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/orders/${o.id}`}
                          className="p-1.5 rounded-lg border border-sand hover:bg-oat text-ink"
                          title="View Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Link>
                        <Link
                          href={`/orders/${o.id}/edit`}
                          className="p-1.5 rounded-lg border border-sand hover:bg-oat text-ink"
                          title="Edit Order"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          onClick={() => handleDelete(o)}
                          className="p-1.5 rounded-lg border border-sand hover:bg-terracotta-light text-terracotta"
                          title="Delete Order"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
