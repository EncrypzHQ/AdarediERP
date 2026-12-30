"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Truck,
  RefreshCw,
  MapPin,
  Phone,
} from "lucide-react";
import { formatDateTime, formatLKR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import type { CurfoxTrackingEvent, CustomerOrder } from "@/server/types";

export default function OrderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id || "");

  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [tracking, setTracking] = useState<CurfoxTrackingEvent[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`/api/orders/${id}`);
    if (res.ok) {
      setOrder(await res.json());
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSyncCurfox = async () => {
    setSyncing(true);
    setMessage("");
    try {
      const res = await fetch(`/api/orders/${id}/curfox/sync`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok) {
        setOrder(data);
        setMessage(data.curfoxSyncMessage || "Sync request completed.");
      } else {
        setMessage(data.error || "Curfox sync failed");
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleRefreshTracking = async () => {
    setTrackingLoading(true);
    setMessage("");
    try {
      const res = await fetch(`/api/orders/${id}/curfox/tracking`);
      const data = await res.json();
      if (res.ok) {
        setTracking(Array.isArray(data) ? data : []);
        load();
      } else {
        setMessage(data.error || "Could not refresh tracking");
      }
    } finally {
      setTrackingLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!order) return;
    if (!window.confirm(`Delete order ${order.waybillNo}?`)) return;
    const res = await fetch(`/api/orders/${order.id}`, { method: "DELETE" });
    if (res.ok) router.push("/orders");
  };

  if (!order) {
    return <div className="text-sm text-muted py-12">Loading order details...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/orders"
            className="text-xs font-semibold text-muted hover:text-ink inline-flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to All Orders
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold font-mono text-ink">
              {order.waybillNo}
            </h1>
            <Badge
              tone={
                order.curfoxSyncStatus === "SYNCED"
                  ? "emerald"
                  : order.curfoxSyncStatus === "FAILED"
                    ? "rose"
                    : "slate"
              }
            >
              {order.curfoxLastStatus || order.curfoxSyncStatus.replace("_", " ")}
            </Badge>
          </div>
          <p className="text-xs text-muted mt-0.5">
            Created {formatDateTime(order.createdAt)} • Order #{order.id}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/orders/${order.id}/edit`}
            className="erp-btn-secondary text-xs"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit
          </Link>
          <button
            onClick={handleDelete}
            className="erp-btn-secondary text-xs text-terracotta border-rose-500/30"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Customer & Items */}
        <div className="lg:col-span-8 space-y-6">
          <div className="erp-card p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <div className="text-muted font-semibold uppercase text-[11px]">
                Customer
              </div>
              <div className="text-base font-bold text-ink">
                {order.customerName}
              </div>
              <div className="flex items-center gap-1.5 text-muted">
                <Phone className="w-3.5 h-3.5 text-sage" />
                {order.primaryPhone}
                {order.secondaryPhone ? ` / ${order.secondaryPhone}` : ""}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-muted font-semibold uppercase text-[11px]">
                Shipping Destination
              </div>
              <div className="text-sm font-semibold text-ink">{order.address}</div>
              <div className="flex items-center gap-1.5 text-muted">
                <MapPin className="w-3.5 h-3.5 text-sage" />
                {order.nearestCity}, {order.district}
                {order.weight ? ` • ${order.weight} kg` : ""}
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div className="erp-card overflow-hidden">
            <div className="px-6 py-4 border-b border-sand font-bold text-sm text-ink">
              Order Items ({order.items.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-oat/70 border-b border-sand text-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-4 py-3 font-semibold">Design</th>
                    <th className="px-4 py-3 font-semibold text-right">Qty</th>
                    <th className="px-4 py-3 font-semibold text-right">Extra PC</th>
                    <th className="px-4 py-3 font-semibold text-right">Line Selling</th>
                    <th className="px-4 py-3 font-semibold text-right">Line Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand/60">
                  {order.items.map((it) => (
                    <tr key={it.id}>
                      <td className="px-4 py-3 font-semibold text-ink">
                        {it.bedsheetType} — {it.bedSize.replace("_", " ")}
                      </td>
                      <td className="px-4 py-3 text-muted">{it.beddingDesign}</td>
                      <td className="px-4 py-3 text-right font-mono">{it.quantity}</td>
                      <td className="px-4 py-3 text-right font-mono">
                        {it.pillowcaseQuantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-ink">
                        {formatLKR(it.lineSellingPrice)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                        {formatLKR(it.lineProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Royal Express (Curfox) Panel */}
          <div className="erp-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-sage" />
                <h2 className="text-base font-bold text-ink">
                  Royal Express (Curfox) Integration
                </h2>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleSyncCurfox}
                  disabled={syncing}
                  className="erp-btn-primary text-xs"
                >
                  <Truck className="w-3.5 h-3.5" />
                  {syncing ? "Syncing..." : "Push to Royal Express"}
                </button>
                <button
                  onClick={handleRefreshTracking}
                  disabled={trackingLoading}
                  className="erp-btn-secondary text-xs"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${trackingLoading ? "animate-spin" : ""}`}
                  />
                  Refresh Tracking
                </button>
              </div>
            </div>

            {order.curfoxSyncMessage && (
              <div className="text-xs p-3 rounded-xl bg-oat border border-sand text-ink">
                {order.curfoxSyncMessage}
              </div>
            )}
            {message && (
              <div className="text-xs p-3 rounded-xl bg-sage-light/30 border border-sage/30 text-ink">
                {message}
              </div>
            )}

            {tracking.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-sand text-xs">
                {tracking.map((ev, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-oat"
                  >
                    <div>
                      <div className="font-bold text-ink">{ev.statusName}</div>
                      {ev.userName && (
                        <div className="text-muted">Handled by {ev.userName}</div>
                      )}
                    </div>
                    <div className="text-right text-muted">
                      <div>{ev.dateTime ? formatDateTime(ev.dateTime) : "—"}</div>
                      <div>{ev.dateTimeAgo}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Financial Breakdown */}
        <div className="lg:col-span-4">
          <div className="erp-card p-6 space-y-3 text-xs">
            <h2 className="text-base font-bold text-ink mb-2">
              Order Profit Summary
            </h2>
            <div className="flex justify-between">
              <span className="text-muted">Total Selling Price</span>
              <span className="font-mono font-bold text-ink">
                {formatLKR(order.totalSellingPrice)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Delivery Charge</span>
              <span className="font-mono text-ink">
                {formatLKR(order.deliveryCharge)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">COD Value</span>
              <span className="font-mono font-bold text-ink">
                {formatLKR(order.codValue)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-sand">
              <span className="text-muted">Gross Profit</span>
              <span className="font-mono font-bold text-ink">
                {formatLKR(order.grossProfit)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Discount</span>
              <span className="font-mono text-terracotta">
                -{formatLKR(order.discount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Delivery Deduction (&gt; 400)</span>
              <span className="font-mono text-terracotta">
                -{formatLKR(Math.max(0, order.deliveryCharge - 400))}
              </span>
            </div>
            <div className="flex justify-between items-center pt-3 border-t border-sand">
              <span className="text-sm font-bold text-ink">Net Profit</span>
              <span className="text-xl font-mono font-bold text-emerald-700">
                {formatLKR(order.netProfit)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
