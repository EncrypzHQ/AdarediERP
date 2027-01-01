"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  TrendingUp,
  ShoppingBag,
  Wallet,
  Calendar,
  MapPin,
  PlusCircle,
  ArrowUpRight,
  Layers,
  Truck,
  Package,
} from "lucide-react";
import { getCurfoxStatusInfo } from "@/lib/curfox-status";
import { formatDate, formatLKR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import type { DashboardView } from "@/server/types";

const PERIODS = [
  { days: 7, label: "Last 7 Days" },
  { days: 30, label: "Last 30 Days" },
  { days: 90, label: "Last 90 Days" },
  { days: 0, label: "All Time" },
];

export function DashboardClient() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<DashboardView | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncingCurfox, setSyncingCurfox] = useState(false);

  const load = useCallback(async (periodDays: number) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?days=${periodDays}`);
      const json = (await res.json()) as DashboardView;
      setData(json);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSyncRoyalExpress = async () => {
    if (syncingCurfox) return;
    setSyncingCurfox(true);
    try {
      await fetch("/api/curfox/sync-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      await load(days);
      window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
    } finally {
      setSyncingCurfox(false);
    }
  };

  useEffect(() => {
    load(days);
    const onSynced = () => {
      load(days);
    };
    window.addEventListener("adaredi:orders-synced", onSynced);
    return () => window.removeEventListener("adaredi:orders-synced", onSynced);
  }, [days, load]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-64 bg-sand rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 erp-card" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const maxDailyRev = Math.max(1, ...data.dailyTrend.map((d) => d.revenue));
  const profitMargin =
    data.totalRevenue > 0
      ? Math.round((data.netProfit / data.totalRevenue) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header + Period Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sage">
            ADAREDI.COM • Live Analytics
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink mt-0.5">
            Orders &amp; Profit Dashboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-cream border border-sand p-1 rounded-xl">
            {PERIODS.map((p) => (
              <button
                key={p.days}
                onClick={() => setDays(p.days)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  days === p.days
                    ? "bg-sage text-white"
                    : "text-muted hover:text-ink"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleSyncRoyalExpress}
            disabled={syncingCurfox}
            className="erp-btn-secondary text-xs"
          >
            <Truck
              className={`w-3.5 h-3.5 ${syncingCurfox ? "animate-pulse text-sage" : ""}`}
            />
            {syncingCurfox ? "Syncing..." : "Sync Royal Express"}
          </button>
          <Link href="/orders/new" className="erp-btn-primary text-xs">
            <PlusCircle className="w-4 h-4" /> New Order
          </Link>
        </div>
      </div>

      {/* Period KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="erp-card p-5">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>Net Profit</span>
            <span className="p-2 rounded-xl bg-sage-light text-sage">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-ink mt-2">
            {formatLKR(data.netProfit)}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-muted">
            <span>Gross: {formatLKR(data.grossProfit)}</span>
            <Badge tone="emerald">{profitMargin}% margin</Badge>
          </div>
        </div>

        <div className="erp-card p-5">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>Total Revenue</span>
            <span className="p-2 rounded-xl bg-sky-50 text-sky-700">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-ink mt-2">
            {formatLKR(data.totalRevenue)}
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted">
            <span>COD: {formatLKR(data.totalCod)}</span>
            <span>Avg: {formatLKR(data.avgOrderValue)}</span>
          </div>
        </div>

        <div className="erp-card p-5">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>Orders &amp; Items</span>
            <span className="p-2 rounded-xl bg-amber-50 text-amber-700">
              <ShoppingBag className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-ink mt-2">
            {data.totalOrders} Orders
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted">
            <span>{data.totalItems} bedsheet sets</span>
            <span>Avg Profit: {formatLKR(data.avgNetProfit)}</span>
          </div>
        </div>

        <div className="erp-card p-5">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>Discounts &amp; Delivery</span>
            <span className="p-2 rounded-xl bg-rose-50 text-terracotta">
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-ink mt-2">
            {formatLKR(data.totalDeliveryCharge)}
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted">
            <span>Delivery Charges</span>
            <span>Discounts: {formatLKR(data.totalDiscount)}</span>
          </div>
        </div>
      </div>

      {/* Unshipped Orders & Bedsheets to Send */}
      <div className="erp-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-sage/30">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-amber-50 text-amber-700 shrink-0">
            <Package className="w-5 h-5" />
          </span>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">
              Unshipped Dispatch Queue
            </div>
            <div className="text-sm sm:text-base font-bold text-ink mt-0.5">
              <span className="text-sage">{data.unshippedOrdersCount} Orders</span>{" "}
              to ship •{" "}
              <span className="text-sage">{data.unshippedBedsheetQty} Bedsheets</span>{" "}
              to send
            </div>
          </div>
        </div>
        <Link href="/orders" className="erp-btn-primary text-xs shrink-0">
          Manage &amp; Mark Shipped →
        </Link>
      </div>

      {/* Predictable COD Payout & Bi-Weekly Friday Schedule */}
      {data.codPayoutForecast && (
        <div className="erp-card p-5 border-sage/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Truck className="w-4 h-4 text-sage" />
              <h2 className="text-sm font-bold text-ink">
                Predictable COD Payout (Delivered Royal Express Orders)
              </h2>
              <Badge tone="emerald">Every 2 Weeks • Friday</Badge>
            </div>
            <Link
              href="/finance"
              className="text-xs font-semibold text-sage hover:underline inline-flex items-center gap-1"
            >
              Manage COD Payouts <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-oat border border-sage/40">
              <div className="text-muted flex items-center justify-between">
                <span>Predictable Net Payout</span>
                <Badge tone="emerald">
                  {data.codPayoutForecast.deliveredOrdersCount} Delivered
                </Badge>
              </div>
              <div className="text-xl font-mono font-bold text-emerald-700 mt-1">
                {formatLKR(data.codPayoutForecast.predictableNetPayout)}
              </div>
              <div className="text-[11px] text-muted mt-1">
                Gross COD: {formatLKR(data.codPayoutForecast.predictableGrossCod)}{" "}
                • Fees: -{formatLKR(data.codPayoutForecast.predictableCourierFees)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-oat border border-sand/70">
              <div className="text-muted flex items-center justify-between">
                <span>In-Transit COD (Not Delivered)</span>
                <Badge tone="blue">
                  {data.codPayoutForecast.inTransitOrdersCount} Orders
                </Badge>
              </div>
              <div className="text-lg font-mono font-bold text-ink mt-1">
                {formatLKR(data.codPayoutForecast.inTransitNetPayout)}
              </div>
              <div className="text-[11px] text-muted mt-1">
                Gross: {formatLKR(data.codPayoutForecast.inTransitGrossCod)} •
                Adds on delivery
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-oat border border-sand/70">
              <div className="text-muted flex items-center justify-between">
                <span>Upcoming Payout Friday</span>
                <Badge
                  tone={
                    data.codPayoutForecast.daysUntilUpcomingPayout <= 1
                      ? "emerald"
                      : "amber"
                  }
                >
                  {data.codPayoutForecast.upcomingRelativeLabel}
                </Badge>
              </div>
              <div className="text-sm font-bold text-ink mt-1.5">
                {data.codPayoutForecast.upcomingPayoutLabel}
              </div>
              <div className="text-[11px] text-muted mt-1">
                Delivered Profit:{" "}
                <span className="font-mono font-semibold text-emerald-700">
                  {formatLKR(data.codPayoutForecast.predictableNetProfit)}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-oat border border-sand/70">
              <div className="text-muted flex items-center justify-between">
                <span>Next Payout Friday</span>
                <Badge tone="slate">+2 Weeks</Badge>
              </div>
              <div className="text-sm font-bold text-ink mt-1.5">
                {data.codPayoutForecast.followingPayoutLabel}
              </div>
              <div className="text-[11px] text-muted mt-1">
                Bi-weekly Friday payout schedule
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Current Month Summary Banner */}
      <div className="erp-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Calendar className="w-4 h-4 text-sage" />
          <h2 className="text-sm font-bold text-ink">Current Month Summary</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-oat border border-sand/70">
            <div className="text-muted">Month Orders</div>
            <div className="text-base font-bold text-ink mt-0.5">
              {data.currentMonthOrders} ({data.currentMonthItems} items)
            </div>
          </div>
          <div className="p-3 rounded-xl bg-oat border border-sand/70">
            <div className="text-muted">Month Revenue</div>
            <div className="text-base font-bold text-ink mt-0.5">
              {formatLKR(data.currentMonthRevenue)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-oat border border-sand/70">
            <div className="text-muted">Month Net Profit</div>
            <div className="text-base font-bold text-emerald-700 mt-0.5">
              {formatLKR(data.currentMonthNetProfit)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-oat border border-sand/70">
            <div className="text-muted">Top District / City</div>
            <div className="text-sm font-bold text-ink mt-0.5 truncate">
              {data.currentMonthTopDistrict} / {data.currentMonthTopCity}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-oat border border-sand/70">
            <div className="text-muted">Best Product Type</div>
            <div className="text-base font-bold text-ink mt-0.5">
              {data.currentMonthBestProductType}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-oat border border-sand/70">
            <div className="text-muted">Top Bed Size</div>
            <div className="text-base font-bold text-ink mt-0.5">
              {data.currentMonthTopBedSize}
            </div>
          </div>
        </div>
      </div>

      {/* Daily Trend + Type / Bed Size */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="erp-card p-6 lg:col-span-7">
          <h2 className="text-base font-bold text-ink mb-1">
            Daily Revenue &amp; Net Profit Analysis
          </h2>
          <p className="text-xs text-muted mb-5">
            Day-by-day order volume, selling revenue, and net profit
          </p>

          {data.dailyTrend.length === 0 ? (
            <p className="text-xs text-muted py-6">No orders in this period.</p>
          ) : (
            <div className="space-y-3">
              {data.dailyTrend.map((d) => (
                <div key={d.date} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-muted">
                      {formatDate(d.date)} • {d.orders} ord ({d.items} items)
                    </span>
                    <span className="font-semibold text-ink">
                      {formatLKR(d.revenue)}{" "}
                      <span className="text-emerald-700 ml-1">
                        (Net {formatLKR(d.netProfit)})
                      </span>
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-oat overflow-hidden flex">
                    <div
                      className="h-full bg-sage rounded-full"
                      style={{
                        width: `${Math.max(6, (d.revenue / maxDailyRev) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Bedsheet Type */}
          <div className="erp-card p-6">
            <h2 className="text-base font-bold text-ink mb-4">
              By Bedsheet Type (Flat vs Fitted)
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {data.byBedsheetType.map((t) => (
                <div
                  key={t.type}
                  className="p-4 rounded-xl bg-oat border border-sand/70"
                >
                  <Badge tone={t.type === "FITTED" ? "emerald" : "blue"}>
                    {t.type}
                  </Badge>
                  <div className="text-lg font-bold text-ink mt-2">
                    {formatLKR(t.revenue)}
                  </div>
                  <div className="text-xs text-muted mt-0.5">
                    {t.quantity} sets sold
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bed Size */}
          <div className="erp-card p-6">
            <h2 className="text-base font-bold text-ink mb-3">By Bed Size</h2>
            <div className="space-y-2 text-xs">
              {data.byBedSize.map((s) => (
                <div
                  key={s.label}
                  className="flex items-center justify-between py-1.5 border-b border-sand/60 last:border-0"
                >
                  <span className="font-semibold text-ink">
                    {s.label}{" "}
                    <span className="text-muted font-normal">({s.orders} qty)</span>
                  </span>
                  <span className="font-mono font-bold text-ink">
                    {formatLKR(s.revenue)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* District, Top Designs & Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="erp-card p-6 lg:col-span-4">
          <div className="flex items-center gap-2 mb-4">
            <MapPin className="w-4 h-4 text-sage" />
            <h2 className="text-base font-bold text-ink">Top Districts &amp; Cities</h2>
          </div>
          <div className="space-y-2.5 text-xs">
            {data.byDistrict.slice(0, 8).map((d) => (
              <div
                key={d.label}
                className="flex items-center justify-between py-1.5 border-b border-sand/60 last:border-0"
              >
                <div>
                  <span className="font-semibold text-ink">{d.label}</span>
                  <span className="text-muted ml-1.5">({d.orders} ord)</span>
                </div>
                <div className="text-right font-mono">
                  <div className="font-bold text-ink">{formatLKR(d.revenue)}</div>
                  <div className="text-[11px] text-emerald-700">
                    +{formatLKR(d.netProfit)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="erp-card p-6 lg:col-span-4">
          <h2 className="text-base font-bold text-ink mb-4">
            Top Bedding Designs
          </h2>
          <div className="space-y-2.5 text-xs">
            {data.byBeddingDesign.slice(0, 8).map((des) => (
              <div
                key={des.design}
                className="flex items-center justify-between py-1.5 border-b border-sand/60 last:border-0"
              >
                <div>
                  <span className="font-semibold text-ink">{des.design}</span>
                  <span className="text-muted ml-1.5">({des.quantity} qty)</span>
                </div>
                <div className="text-right font-mono">
                  <div className="font-bold text-ink">{formatLKR(des.revenue)}</div>
                  <div className="text-[11px] text-emerald-700">
                    +{formatLKR(des.profit)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="erp-card p-6 lg:col-span-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-ink">Recent Orders</h2>
            <Link
              href="/orders"
              className="text-xs font-semibold text-sage hover:underline inline-flex items-center gap-1"
            >
              View All <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="space-y-2.5 text-xs">
            {data.recentOrders.slice(0, 7).map((o) => (
              <Link
                key={o.id}
                href={`/orders/${o.id}`}
                className="flex items-center justify-between p-2.5 rounded-xl bg-oat/70 hover:bg-oat border border-sand/60 transition"
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-bold text-sage">
                      {o.orderNo || o.waybillNo || `#${o.id}`}
                    </span>
                    {o.waybillNo ? (
                      o.orderNo ? (
                        <span className="font-mono text-[10px] text-muted">
                          WB: {o.waybillNo}
                        </span>
                      ) : null
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold text-[10px]">
                        No Waybill
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-ink truncate">
                    {o.customerName}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 flex-wrap text-[11px] text-muted">
                    <span>
                      {o.district} • {o.itemCount} items
                    </span>
                    {(() => {
                      const cf = getCurfoxStatusInfo(o);
                      return (
                        <Badge tone={cf.tone}>
                          <Truck className="w-2.5 h-2.5 mr-1" />
                          {cf.label}
                        </Badge>
                      );
                    })()}
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-bold text-ink">
                    {formatLKR(o.totalSellingPrice)}
                  </div>
                  <div className="text-[11px] text-emerald-700">
                    Net {formatLKR(o.netProfit)}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
