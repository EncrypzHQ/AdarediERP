"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Truck,
  Phone,
  Eye,
  Search,
  RotateCcw,
} from "lucide-react";
import {
  getCurfoxStatusInfo,
  isFailedOrder,
  isRescheduledOrder,
} from "@/lib/curfox-status";
import { formatDateTime, formatLKR } from "@/lib/format";
import { getPaymentMethodConfig } from "@/lib/payment";
import { Badge } from "@/components/ui/Badge";
import type { CustomerOrder, OrderStatus } from "@/server/types";

export default function RescheduledAndFailedOrdersPage() {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [tab, setTab] = useState<"all" | "rescheduled" | "failed">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncingCurfox, setSyncingCurfox] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/orders", { cache: "no-store" });
      const data = await res.json();
      setOrders(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onSynced = () => load();
    window.addEventListener("adaredi:orders-synced", onSynced);
    return () => window.removeEventListener("adaredi:orders-synced", onSynced);
  }, [load]);

  const handleSyncCurfox = async () => {
    if (syncingCurfox) return;
    setSyncingCurfox(true);
    setSyncMsg(null);
    try {
      const res = await fetch("/api/orders/sync-curfox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        await load();
        window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
        setSyncMsg(
          `Checked ${json.checkedCount ?? 0} waybill(s) on Royal Express (${json.updatedCount ?? 0} updated).`
        );
      } else {
        setSyncMsg(json.error || "Failed to sync Royal Express statuses.");
      }
    } finally {
      setSyncingCurfox(false);
    }
  };

  const updateOrderStatus = async (order: CustomerOrder, status: OrderStatus) => {
    setUpdatingId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderStatus: status }),
      });
      if (res.ok) {
        await load();
        window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const rescheduledOrders = orders.filter((o) => isRescheduledOrder(o));
  const failedOrders = orders.filter((o) => isFailedOrder(o));

  const rescheduledAtRisk = rescheduledOrders.reduce(
    (s, o) => s + (o.codValue || o.totalSellingPrice),
    0
  );
  const failedCourierLoss = failedOrders.reduce(
    (s, o) => s + Math.max(0, o.deliveryCharge || 0),
    0
  );

  const q = search.trim().toLowerCase();
  const baseList =
    tab === "rescheduled"
      ? rescheduledOrders
      : tab === "failed"
        ? failedOrders
        : [...rescheduledOrders, ...failedOrders];

  // Deduplicate in "all" view
  const seen = new Set<number>();
  const deduped = baseList.filter((o) => {
    if (seen.has(o.id)) return false;
    seen.add(o.id);
    return true;
  });

  const visible = deduped.filter((o) => {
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
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-500">
            Delivery Exceptions &amp; Recovery
          </p>
          <h1 className="text-2xl font-bold text-ink mt-0.5">
            Rescheduled &amp; Failed Orders
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Track courier-rescheduled deliveries for customer follow-up and monitor failed / returned orders
          </p>
        </div>
        <button
          type="button"
          onClick={handleSyncCurfox}
          disabled={syncingCurfox}
          className="erp-btn-primary text-xs"
        >
          <Truck className={`w-3.5 h-3.5 ${syncingCurfox ? "animate-pulse" : ""}`} />
          {syncingCurfox ? "Syncing Royal Express..." : "Sync Royal Express Status"}
        </button>
      </div>

      {syncMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-cream border border-sand text-xs text-ink flex items-center justify-between">
          <span>{syncMsg}</span>
          <button
            type="button"
            onClick={() => setSyncMsg(null)}
            className="text-muted hover:text-ink font-semibold ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div
          onClick={() => setTab(tab === "rescheduled" ? "all" : "rescheduled")}
          className="erp-card p-5 flex items-center justify-between cursor-pointer hover:border-amber-500/50 transition"
        >
          <div>
            <div className="text-xs font-medium text-muted">
              Rescheduled / On-Hold Deliveries
            </div>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
              {rescheduledOrders.length} Orders
            </div>
            <div className="text-xs text-muted mt-1">
              Order Value at Risk: {formatLKR(rescheduledAtRisk)}
            </div>
          </div>
          <span className="p-3 rounded-xl bg-amber-50 text-amber-700">
            <Clock className="w-5 h-5" />
          </span>
        </div>

        <div
          onClick={() => setTab(tab === "failed" ? "all" : "failed")}
          className="erp-card p-5 flex items-center justify-between cursor-pointer hover:border-rose-500/50 transition"
        >
          <div>
            <div className="text-xs font-medium text-muted">
              Failed / Returned / Cancelled Orders
            </div>
            <div className="text-2xl font-bold text-terracotta mt-1">
              {failedOrders.length} Orders
            </div>
            <div className="text-xs text-muted mt-1">
              Lost Courier Charges:{" "}
              <span className="font-mono font-semibold text-terracotta">
                -{formatLKR(failedCourierLoss)}
              </span>
            </div>
          </div>
          <span className="p-3 rounded-xl bg-rose-50 text-terracotta">
            <AlertTriangle className="w-5 h-5" />
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="erp-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-oat p-1 rounded-xl w-fit">
          {[
            { id: "all", label: `All (${deduped.length})` },
            { id: "rescheduled", label: `Rescheduled (${rescheduledOrders.length})` },
            { id: "failed", label: `Failed / Returned (${failedOrders.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as "all" | "rescheduled" | "failed")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                tab === t.id
                  ? "bg-sage text-white"
                  : "text-muted hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-stone absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search waybill, customer, phone..."
            className="erp-input pl-8 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Table */}
      <div className="erp-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-oat/70 border-b border-sand text-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Order &amp; Waybill</th>
                <th className="px-4 py-3 font-semibold">Customer &amp; Phone</th>
                <th className="px-4 py-3 font-semibold">Issue / Courier Status</th>
                <th className="px-4 py-3 font-semibold text-right">COD / Selling</th>
                <th className="px-4 py-3 font-semibold text-right">Profit / Loss</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    Loading orders...
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    No rescheduled or failed orders found.
                  </td>
                </tr>
              ) : (
                visible.map((o) => {
                  const cf = getCurfoxStatusInfo(o);
                  const isLost =
                    o.orderStatus === "FAILED" ||
                    o.orderStatus === "RETURNED" ||
                    o.orderStatus === "CANCELLED";
                  return (
                    <tr key={o.id} className="hover:bg-oat/40">
                      <td className="px-4 py-3">
                        <Link
                          href={`/orders/${o.id}`}
                          className="font-mono font-bold text-sage hover:underline"
                        >
                          {o.orderNo || o.waybillNo || `#${o.id}`}
                        </Link>
                        {o.waybillNo && (
                          <div className="font-mono text-[11px] text-ink font-semibold">
                            WB: {o.waybillNo}
                          </div>
                        )}
                        <div className="text-[11px] text-muted">
                          {formatDateTime(o.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink">
                          {o.customerName}
                        </div>
                        <a
                          href={`tel:${o.primaryPhone}`}
                          className="inline-flex items-center gap-1 text-sage hover:underline font-medium"
                        >
                          <Phone className="w-3 h-3" /> {o.primaryPhone}
                        </a>
                        <div className="text-muted text-[11px]">
                          {o.nearestCity}, {o.district}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isLost && <Badge tone="rose">{o.orderStatus}</Badge>}
                          <Badge tone={cf.tone}>
                            <Truck className="w-3 h-3 mr-1" />
                            {cf.label}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <div className="font-bold text-ink">
                          {formatLKR(o.totalSellingPrice)}
                        </div>
                        <div className="text-[11px] text-muted">
                          {getPaymentMethodConfig(o.paymentMethod).shortLabel} •
                          COD {formatLKR(o.codValue)}
                        </div>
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
                          {!isLost ? (
                            <button
                              type="button"
                              disabled={updatingId === o.id}
                              onClick={() => updateOrderStatus(o, "FAILED")}
                              className="px-2.5 py-1 rounded-lg bg-terracotta text-white hover:bg-terracotta-dark disabled:opacity-50 text-[11px] font-semibold transition"
                            >
                              Mark Failed
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={updatingId === o.id}
                              onClick={() => updateOrderStatus(o, "ACTIVE")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-sand hover:bg-oat text-[11px] font-semibold text-ink transition"
                              title="Restore to Active"
                            >
                              <RotateCcw className="w-3 h-3" /> Restore
                            </button>
                          )}
                          <Link
                            href={`/orders/${o.id}`}
                            className="p-1.5 rounded-lg border border-sand hover:bg-oat text-ink"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
