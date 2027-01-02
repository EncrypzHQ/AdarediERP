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
  Sparkles,
  Award,
  Flame,
} from "lucide-react";
import { getCurfoxStatusInfo } from "@/lib/curfox-status";
import { formatDate, formatLKR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import type { DashboardView } from "@/server/types";

const PERIODS = [
  { days: 7, label: "7 Days" },
  { days: 30, label: "30 Days" },
  { days: 90, label: "90 Days" },
  { days: 0, label: "All Time" },
];

const SIZE_BAR_GRADIENTS = [
  "from-blue-500 to-cyan-400",
  "from-violet-500 to-fuchsia-400",
  "from-emerald-500 to-teal-400",
  "from-amber-500 to-orange-400",
  "from-rose-500 to-pink-400",
];

const RANK_PILLS = [
  "bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm",
  "bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-sm",
  "bg-gradient-to-br from-fuchsia-500 to-rose-500 text-white shadow-sm",
  "bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm",
  "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm",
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
        <div className="h-32 rounded-3xl bg-gradient-to-r from-blue-600/30 via-indigo-600/30 to-violet-600/30" />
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
  const maxSizeRev = Math.max(1, ...data.byBedSize.map((s) => s.revenue));
  const maxDistrictRev = Math.max(1, ...data.byDistrict.map((d) => d.revenue));
  const profitMargin =
    data.totalRevenue > 0
      ? Math.round((data.netProfit / data.totalRevenue) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Colourful Hero Header Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 p-6 sm:p-7 text-white shadow-soft">
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-cyan-400/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-fuchsia-400/25 blur-3xl" />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-sm px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-cyan-100 border border-white/20">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              ADAREDI.COM • Live Operations &amp; Profit Hub
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-2.5">
              Orders &amp; Profit Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/90 mt-1">
              Real-time revenue, net profit margins, Royal Express COD payouts &amp; dispatch queue
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 bg-black/20 backdrop-blur-md border border-white/15 p-1 rounded-xl">
              {PERIODS.map((p) => (
                <button
                  key={p.days}
                  onClick={() => setDays(p.days)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    days === p.days
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-blue-100 hover:text-white hover:bg-white/10"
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
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-sm transition disabled:opacity-60"
            >
              <Truck
                className={`w-3.5 h-3.5 ${syncingCurfox ? "animate-pulse text-amber-300" : "text-cyan-200"}`}
              />
              {syncingCurfox ? "Syncing..." : "Sync Royal Express"}
            </button>
            <Link
              href="/orders/new"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-md transition"
            >
              <PlusCircle className="w-4 h-4" /> New Order
            </Link>
          </div>
        </div>
      </div>

      {/* Vibrant 4-Color Period KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Net Profit — Emerald/Teal */}
        <div className="relative overflow-hidden erp-card p-5 border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 via-transparent to-teal-500/5">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400" />
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <span>Net Profit</span>
            <span className="p-2.5 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-ink mt-2.5 tracking-tight">
            {formatLKR(data.netProfit)}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-muted">
            <span>Gross: {formatLKR(data.grossProfit)}</span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
              {profitMargin}% margin
            </span>
          </div>
        </div>

        {/* Total Revenue — Blue/Cyan */}
        <div className="relative overflow-hidden erp-card p-5 border-blue-500/30 bg-gradient-to-br from-blue-500/10 via-transparent to-cyan-500/5">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-blue-500 via-sky-400 to-cyan-400" />
          <div className="flex items-center justify-between text-xs font-semibold text-blue-600 dark:text-sky-400">
            <span>Total Revenue</span>
            <span className="p-2.5 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 text-white shadow-sm">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-ink mt-2.5 tracking-tight">
            {formatLKR(data.totalRevenue)}
          </div>
          <div className="mt-3 flex justify-between text-xs text-muted">
            <span>COD: {formatLKR(data.totalCod)}</span>
            <span className="font-semibold text-sky-600 dark:text-sky-400">
              Avg: {formatLKR(data.avgOrderValue)}
            </span>
          </div>
        </div>

        {/* Orders & Items — Violet/Fuchsia */}
        <div className="relative overflow-hidden erp-card p-5 border-violet-500/30 bg-gradient-to-br from-violet-500/10 via-transparent to-fuchsia-500/5">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500" />
          <div className="flex items-center justify-between text-xs font-semibold text-violet-600 dark:text-violet-400">
            <span>Orders &amp; Items</span>
            <span className="p-2.5 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-sm">
              <ShoppingBag className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-ink mt-2.5 tracking-tight">
            {data.totalOrders} Orders
          </div>
          <div className="mt-3 flex justify-between text-xs text-muted">
            <span>{data.totalItems} bedsheet sets</span>
            <span className="font-semibold text-violet-600 dark:text-violet-300">
              Avg: {formatLKR(data.avgNetProfit)}
            </span>
          </div>
        </div>

        {/* Discounts & Delivery — Amber/Rose */}
        <div className="relative overflow-hidden erp-card p-5 border-rose-500/30 bg-gradient-to-br from-amber-500/10 via-transparent to-rose-500/10">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500" />
          <div className="flex items-center justify-between text-xs font-semibold text-rose-600 dark:text-rose-400">
            <span>Discounts &amp; Delivery</span>
            <span className="p-2.5 rounded-xl bg-gradient-to-br from-amber-500 to-rose-500 text-white shadow-sm">
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-ink mt-2.5 tracking-tight">
            {formatLKR(data.totalDeliveryCharge)}
          </div>
          <div className="mt-3 flex justify-between text-xs text-muted">
            <span>Delivery Charges</span>
            <span className="font-semibold text-rose-600 dark:text-rose-400">
              Disc: {formatLKR(data.totalDiscount)}
            </span>
          </div>
        </div>
      </div>

      {/* Unshipped Dispatch Queue Banner */}
      <div className="relative overflow-hidden erp-card p-5 border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="p-3 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shrink-0">
            <Package className="w-5 h-5" />
          </span>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Unshipped Dispatch Queue
            </div>
            <div className="text-base sm:text-lg font-extrabold text-ink mt-0.5 flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300">
                {data.unshippedOrdersCount} Orders to Ship
              </span>
              <span className="text-muted font-normal">•</span>
              <span className="px-2.5 py-0.5 rounded-lg bg-orange-500/20 text-orange-700 dark:text-orange-300">
                {data.unshippedBedsheetQty} Bedsheets to Send
              </span>
            </div>
          </div>
        </div>
        <Link
          href="/orders"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition shrink-0"
        >
          Manage &amp; Mark Shipped →
        </Link>
      </div>

      {/* Predictable COD Payout & Bi-Weekly Friday Schedule */}
      {data.codPayoutForecast && (
        <div className="erp-card p-5 border-cyan-500/30 bg-gradient-to-br from-cyan-500/5 via-transparent to-blue-500/5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="p-2 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white">
                <Truck className="w-4 h-4" />
              </span>
              <h2 className="text-sm font-bold text-ink">
                Predictable COD Payout (Delivered Royal Express Orders)
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                Every 2 Weeks • Friday
              </span>
            </div>
            <Link
              href="/finance"
              className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
            >
              Manage COD Payouts <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-teal-500/5 border border-emerald-500/30">
              <div className="text-muted flex items-center justify-between">
                <span className="font-semibold">Predictable Net Payout</span>
                <Badge tone="emerald">
                  {data.codPayoutForecast.deliveredOrdersCount} Delivered
                </Badge>
              </div>
              <div className="text-xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400 mt-1.5">
                {formatLKR(data.codPayoutForecast.predictableNetPayout)}
              </div>
              <div className="text-[11px] text-muted mt-1">
                Gross COD: {formatLKR(data.codPayoutForecast.predictableGrossCod)}{" "}
                • Fees: -{formatLKR(data.codPayoutForecast.predictableCourierFees)}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-500/15 to-blue-500/5 border border-sky-500/30">
              <div className="text-muted flex items-center justify-between">
                <span className="font-semibold">In-Transit COD</span>
                <Badge tone="blue">
                  {data.codPayoutForecast.inTransitOrdersCount} Orders
                </Badge>
              </div>
              <div className="text-xl font-mono font-extrabold text-sky-600 dark:text-sky-400 mt-1.5">
                {formatLKR(data.codPayoutForecast.inTransitNetPayout)}
              </div>
              <div className="text-[11px] text-muted mt-1">
                Gross: {formatLKR(data.codPayoutForecast.inTransitGrossCod)} •
                Adds on delivery
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/15 to-yellow-500/5 border border-amber-500/30">
              <div className="text-muted flex items-center justify-between">
                <span className="font-semibold">Upcoming Payout Friday</span>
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
              <div className="text-sm font-bold text-ink mt-2">
                {data.codPayoutForecast.upcomingPayoutLabel}
              </div>
              <div className="text-[11px] text-muted mt-1">
                Delivered Profit:{" "}
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatLKR(data.codPayoutForecast.predictableNetProfit)}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-500/15 to-violet-500/5 border border-indigo-500/30">
              <div className="text-muted flex items-center justify-between">
                <span className="font-semibold">Next Payout Friday</span>
                <Badge tone="purple">+2 Weeks</Badge>
              </div>
              <div className="text-sm font-bold text-ink mt-2">
                {data.codPayoutForecast.followingPayoutLabel}
              </div>
              <div className="text-[11px] text-muted mt-1">
                Bi-weekly Friday payout schedule
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Current Month Summary — 6 Vibrant Tinted Tiles */}
      <div className="erp-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <span className="p-1.5 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 text-white">
            <Calendar className="w-4 h-4" />
          </span>
          <h2 className="text-sm font-bold text-ink">Current Month Highlights</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/25">
            <div className="text-indigo-600 dark:text-indigo-300 font-semibold">
              Month Orders
            </div>
            <div className="text-base font-extrabold text-ink mt-1">
              {data.currentMonthOrders}{" "}
              <span className="text-xs font-medium text-muted">
                ({data.currentMonthItems} items)
              </span>
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/25">
            <div className="text-sky-600 dark:text-sky-300 font-semibold">
              Month Revenue
            </div>
            <div className="text-base font-extrabold text-ink mt-1">
              {formatLKR(data.currentMonthRevenue)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25">
            <div className="text-emerald-600 dark:text-emerald-300 font-semibold">
              Month Net Profit
            </div>
            <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
              {formatLKR(data.currentMonthNetProfit)}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-violet-500/10 border border-violet-500/25">
            <div className="text-violet-600 dark:text-violet-300 font-semibold">
              Top District / City
            </div>
            <div className="text-sm font-extrabold text-ink mt-1 truncate">
              {data.currentMonthTopDistrict} / {data.currentMonthTopCity}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-fuchsia-500/10 border border-fuchsia-500/25">
            <div className="text-fuchsia-600 dark:text-fuchsia-300 font-semibold">
              Best Product Type
            </div>
            <div className="text-base font-extrabold text-ink mt-1">
              {data.currentMonthBestProductType}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25">
            <div className="text-amber-600 dark:text-amber-300 font-semibold">
              Top Bed Size
            </div>
            <div className="text-base font-extrabold text-ink mt-1">
              {data.currentMonthTopBedSize}
            </div>
          </div>
        </div>
      </div>

      {/* Daily Trend Dual-Bar Chart + Bedsheet Type / Bed Size */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="erp-card p-6 lg:col-span-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-bold text-ink">
                Daily Revenue &amp; Net Profit Analysis
              </h2>
              <p className="text-xs text-muted">
                Day-by-day order volume, selling revenue, and net profit
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400">
                <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-r from-blue-500 to-cyan-400" />
                Revenue
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" />
                Net Profit
              </span>
            </div>
          </div>

          {data.dailyTrend.length === 0 ? (
            <p className="text-xs text-muted py-6">No orders in this period.</p>
          ) : (
            <div className="space-y-4">
              {data.dailyTrend.map((d) => {
                const revPct = Math.max(6, (d.revenue / maxDailyRev) * 100);
                const profPct = Math.max(
                  0,
                  Math.min(100, (Math.max(0, d.netProfit) / maxDailyRev) * 100)
                );
                return (
                  <div key={d.date} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-muted">
                        <span className="font-semibold text-ink">
                          {formatDate(d.date)}
                        </span>{" "}
                        • {d.orders} ord ({d.items} items)
                      </span>
                      <span className="font-mono font-bold text-ink">
                        {formatLKR(d.revenue)}{" "}
                        <span
                          className={`ml-1.5 ${
                            d.netProfit < 0
                              ? "text-terracotta"
                              : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          (Net {formatLKR(d.netProfit)})
                        </span>
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2.5 rounded-full bg-oat overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-blue-500 via-sky-500 to-cyan-400 transition-all duration-500"
                          style={{ width: `${revPct}%` }}
                        />
                      </div>
                      <div className="h-1.5 rounded-full bg-oat overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                          style={{ width: `${profPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Bedsheet Type */}
          <div className="erp-card p-6">
            <h2 className="text-base font-bold text-ink mb-4">
              Flat vs. Fitted Breakdown
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {data.byBedsheetType.map((t) => {
                const isFitted = t.type === "FITTED";
                return (
                  <div
                    key={t.type}
                    className={`p-4 rounded-2xl border ${
                      isFitted
                        ? "bg-gradient-to-br from-violet-500/15 via-fuchsia-500/10 to-transparent border-violet-500/30"
                        : "bg-gradient-to-br from-blue-500/15 via-cyan-500/10 to-transparent border-blue-500/30"
                    }`}
                  >
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white ${
                        isFitted
                          ? "bg-gradient-to-r from-violet-500 to-fuchsia-500"
                          : "bg-gradient-to-r from-blue-500 to-cyan-500"
                      }`}
                    >
                      {t.type}
                    </span>
                    <div className="text-xl font-extrabold text-ink mt-2.5">
                      {formatLKR(t.revenue)}
                    </div>
                    <div className="text-xs text-muted mt-0.5 font-medium">
                      {t.quantity} sets sold
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bed Size — Colourful Bars */}
          <div className="erp-card p-6">
            <h2 className="text-base font-bold text-ink mb-4">By Bed Size</h2>
            <div className="space-y-3 text-xs">
              {data.byBedSize.map((s, idx) => (
                <div key={s.label} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink">
                      {s.label}{" "}
                      <span className="text-muted font-normal">
                        ({s.orders} qty)
                      </span>
                    </span>
                    <span className="font-mono font-bold text-ink">
                      {formatLKR(s.revenue)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-oat overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${SIZE_BAR_GRADIENTS[idx % SIZE_BAR_GRADIENTS.length]}`}
                      style={{
                        width: `${Math.max(8, (s.revenue / maxSizeRev) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* District, Top Designs & Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Top Districts */}
        <div className="erp-card p-6 lg:col-span-4">
          <div className="flex items-center gap-2 mb-4">
            <span className="p-1.5 rounded-lg bg-gradient-to-br from-rose-500 to-pink-600 text-white">
              <MapPin className="w-4 h-4" />
            </span>
            <h2 className="text-base font-bold text-ink">
              Top Districts &amp; Cities
            </h2>
          </div>
          <div className="space-y-3 text-xs">
            {data.byDistrict.slice(0, 8).map((d, idx) => (
              <div key={d.label} className="space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 ${
                        RANK_PILLS[idx % RANK_PILLS.length]
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-ink truncate">
                      {d.label}
                    </span>
                    <span className="text-muted">({d.orders})</span>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <span className="font-bold text-ink">
                      {formatLKR(d.revenue)}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-oat overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${SIZE_BAR_GRADIENTS[idx % SIZE_BAR_GRADIENTS.length]}`}
                    style={{
                      width: `${Math.max(8, (d.revenue / maxDistrictRev) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Bedding Designs */}
        <div className="erp-card p-6 lg:col-span-4">
          <div className="flex items-center gap-2 mb-4">
            <span className="p-1.5 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white">
              <Award className="w-4 h-4" />
            </span>
            <h2 className="text-base font-bold text-ink">
              Top Bedding Designs
            </h2>
          </div>
          <div className="space-y-2.5 text-xs">
            {data.byBeddingDesign.slice(0, 8).map((des, idx) => (
              <div
                key={des.design}
                className="flex items-center justify-between p-2.5 rounded-xl bg-oat/70 border border-sand/60"
              >
                <div className="flex items-center gap-2.5 min-w-0 pr-2">
                  <span
                    className={`w-6 h-6 rounded-lg text-[11px] font-bold flex items-center justify-center shrink-0 ${
                      RANK_PILLS[idx % RANK_PILLS.length]
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-ink truncate">
                      {des.design}
                    </div>
                    <div className="text-[11px] text-muted">
                      {des.quantity} sets sold
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-bold text-ink">
                    {formatLKR(des.revenue)}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    +{formatLKR(des.profit)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Orders */}
        <div className="erp-card p-6 lg:col-span-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white">
                <Flame className="w-4 h-4" />
              </span>
              <h2 className="text-base font-bold text-ink">Recent Orders</h2>
            </div>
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
                className="flex items-center justify-between p-3 rounded-xl bg-oat/70 hover:bg-oat border border-sand/60 hover:border-blue-500/40 transition"
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-bold text-blue-600 dark:text-sky-400">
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
                  <div className="font-semibold text-ink truncate mt-0.5">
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
                  <div
                    className={`text-[11px] font-semibold ${
                      o.netProfit < 0
                        ? "text-terracotta"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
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
