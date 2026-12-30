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
} from "lucide-react";
import { formatDateTime, formatLKR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import type { CustomerOrder } from "@/server/types";

export default function OrdersListPage() {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [search, setSearch] = useState("");
  const [syncFilter, setSyncFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);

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
  }, [load]);

  const handleDelete = async (order: CustomerOrder) => {
    if (
      !window.confirm(
        `Delete order ${order.waybillNo} (${order.customerName})? This cannot be undone.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/orders/${order.id}`, { method: "DELETE" });
    if (res.ok) load();
  };

  const q = search.trim().toLowerCase();
  const visible = orders.filter((o) => {
    if (syncFilter !== "ALL" && o.curfoxSyncStatus !== syncFilter) return false;
    if (!q) return true;
    return (
      o.waybillNo.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.primaryPhone.toLowerCase().includes(q) ||
      o.nearestCity.toLowerCase().includes(q) ||
      o.district.toLowerCase().includes(q)
    );
  });

  const curfoxTone = (status: string) => {
    if (status === "SYNCED") return "emerald" as const;
    if (status === "FAILED") return "rose" as const;
    return "slate" as const;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">All Orders</h1>
          <p className="text-xs text-muted mt-0.5">
            {orders.length} orders • Selling prices, net profits, and Royal Express (Curfox) status
          </p>
        </div>
        <Link href="/orders/new" className="erp-btn-primary text-xs">
          <PlusCircle className="w-4 h-4" /> New Order
        </Link>
      </div>

      {/* Filters */}
      <div className="erp-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-stone absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search waybill, customer, phone, city, district..."
            className="erp-input pl-8 py-1.5 text-xs"
          />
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

      {/* Orders Table */}
      <div className="erp-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-oat/70 border-b border-sand text-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Waybill &amp; Date</th>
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
                        {o.waybillNo}
                      </Link>
                      <div className="text-[11px] text-muted">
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
                      <Badge tone={curfoxTone(o.curfoxSyncStatus)}>
                        <Truck className="w-3 h-3 mr-1" />
                        {o.curfoxLastStatus || o.curfoxSyncStatus.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      <div className="font-bold text-ink">
                        {formatLKR(o.totalSellingPrice)}
                      </div>
                      <div className="text-[11px] text-muted">
                        COD: {formatLKR(o.codValue)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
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
