"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Download,
  CheckCircle2,
  Clock,
  Trash2,
  Pencil,
  TrendingUp,
  Wallet,
  CreditCard,
  Receipt,
  Search,
  BookOpen,
  ExternalLink,
  AlertTriangle,
  Calendar,
  Truck,
  X,
} from "lucide-react";
import { getCurfoxStatusInfo } from "@/lib/curfox-status";
import { formatDate, formatLKR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import type {
  FinanceCategory,
  FinanceChannel,
  FinanceDashboardData,
  FinanceTransaction,
  MainLedgerRow,
} from "@/server/finance";

const PERIODS = [
  { days: 7, label: "7 Days" },
  { days: 30, label: "30 Days" },
  { days: 90, label: "90 Days" },
  { days: 0, label: "All Time" },
];

const CATEGORY_LABELS: Record<FinanceCategory, string> = {
  fabric_raw_materials: "Fabric & Raw Materials",
  tailoring_labor: "Tailoring & Stitching Labor",
  packaging: "Packaging & Polybags",
  marketing_ads: "Marketing & Meta/TikTok Ads",
  courier_delivery: "Courier & Delivery Bills",
  rent_utilities: "Workshop Rent & Utilities",
  salaries: "Staff Salaries",
  equipment_maintenance: "Machine & Equipment Maintenance",
  wholesale_income: "Wholesale / B2B Income",
  cod_settlement: "Royal Express COD Settlement",
  gateway_payout: "Gateway Payout (PayHere/Koko/Mintpay)",
  other: "Other",
};

const CHANNELS: FinanceChannel[] = [
  "Bank Transfer",
  "Cash",
  "PayHere",
  "Payable",
  "Koko",
  "Mintpay",
  "Royal Express COD",
];

const EMPTY_FORM = () => ({
  date: new Date().toISOString().slice(0, 10),
  type: "expense" as "income" | "expense",
  category: "fabric_raw_materials" as FinanceCategory,
  description: "",
  reference: "",
  paymentChannel: "Bank Transfer" as FinanceChannel,
  amount: "",
  reconciled: true,
  notes: "",
});

export default function FinancePage() {
  const [activeTab, setActiveTab] = useState<"overview" | "ledger">("overview");
  const [days, setDays] = useState(30);
  const [data, setData] = useState<FinanceDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  // Main Ledger Filters
  const [sourceFilter, setSourceFilter] = useState<"all" | "manual" | "order">(
    "all"
  );
  const [flowFilter, setFlowFilter] = useState<
    "all" | "credit" | "debit" | "pending"
  >("all");
  const [search, setSearch] = useState("");

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);

  // COD Order Failed Modal
  const [failedModalOpen, setFailedModalOpen] = useState(false);
  const [failedSearch, setFailedSearch] = useState("");
  const [markingFailedId, setMarkingFailedId] = useState<number | null>(null);

  // COD Payout Complete Modal
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [payoutSearch, setPayoutSearch] = useState("");
  const [markingPayoutId, setMarkingPayoutId] = useState<number | null>(null);
  const [settlingAllDelivered, setSettlingAllDelivered] = useState(false);

  const load = useCallback(async (periodDays: number) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/finance?days=${periodDays}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setData((await res.json()) as FinanceDashboardData);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(days);
    const onSynced = () => load(days);
    window.addEventListener("adaredi:orders-synced", onSynced);
    return () => window.removeEventListener("adaredi:orders-synced", onSynced);
  }, [days, load]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM());
    setError("");
    setModalOpen(true);
  };

  const openEditModal = (txn: FinanceTransaction) => {
    setEditingId(txn.id);
    setForm({
      date: txn.date,
      type: txn.type,
      category: txn.category,
      description: txn.description,
      reference: txn.reference,
      paymentChannel: txn.paymentChannel,
      amount: String(txn.amount),
      reconciled: txn.reconciled,
      notes: txn.notes || "",
    });
    setError("");
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const isEdit = editingId !== null;
      const res = await fetch("/api/finance", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEdit ? { id: editingId, ...form } : form),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to save ledger entry");
        return;
      }
      setModalOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM());
      load(days);
    } finally {
      setSaving(false);
    }
  };

  const toggleReconciled = async (id: number, current: boolean) => {
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, reconciled: !current }),
    });
    if (res.ok) load(days);
  };

  const handleDelete = async (id: number, label: string, amount: number) => {
    if (!window.confirm(`Delete ledger entry "${label}" (${formatLKR(amount)})?`)) {
      return;
    }
    const res = await fetch(`/api/finance?id=${id}`, { method: "DELETE" });
    if (res.ok) load(days);
  };

  const handleMarkCodFailed = async (
    orderId: number,
    refLabel: string,
    deliveryLoss: number
  ) => {
    if (
      !window.confirm(
        `Mark COD Order ${refLabel} as FAILED? This will automatically deduct ${formatLKR(deliveryLoss)} courier charge loss from the Main Ledger and Profit.`
      )
    ) {
      return;
    }
    setMarkingFailedId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderStatus: "FAILED" }),
      });
      if (res.ok) {
        await load(days);
        window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
      }
    } finally {
      setMarkingFailedId(null);
    }
  };

  const handleMarkCodPayoutComplete = async (
    orderId: number,
    refLabel: string,
    amount: number
  ) => {
    if (
      !window.confirm(
        `Mark COD Order ${refLabel} payout as COMPLETE (${formatLKR(amount)})? This will move the amount into your Settled Balance.`
      )
    ) {
      return;
    }
    setMarkingPayoutId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payoutCompleted: true }),
      });
      if (res.ok) {
        await load(days);
        window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
      }
    } finally {
      setMarkingPayoutId(null);
    }
  };

  const handleSettleAllDeliveredCod = async () => {
    const deliveredIds = data?.codPayoutForecast.deliveredOrderIds ?? [];
    if (deliveredIds.length === 0 || settlingAllDelivered) return;
    if (
      !window.confirm(
        `Mark all ${deliveredIds.length} DELIVERED COD order(s) (${formatLKR(data?.codPayoutForecast.predictableNetPayout ?? 0)} net bank payout / ${formatLKR(data?.codPayoutForecast.predictableGrossCod ?? 0)} gross COD) as Payout Complete?`
      )
    ) {
      return;
    }
    setSettlingAllDelivered(true);
    try {
      for (const oid of deliveredIds) {
        await fetch(`/api/orders/${oid}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ payoutCompleted: true }),
        });
      }
      await load(days);
      window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
    } finally {
      setSettlingAllDelivered(false);
    }
  };

  const q = search.trim().toLowerCase();
  const visibleLedger: MainLedgerRow[] = (data?.mainLedger ?? []).filter((r) => {
    if (sourceFilter !== "all" && r.source !== sourceFilter) return false;
    if (flowFilter === "credit" && r.credit <= 0) return false;
    if (flowFilter === "debit" && r.debit <= 0) return false;
    if (flowFilter === "pending" && r.reconciled) return false;
    if (!q) return true;
    return (
      r.description.toLowerCase().includes(q) ||
      r.reference.toLowerCase().includes(q) ||
      r.accountName.toLowerCase().includes(q) ||
      r.accountCode.toLowerCase().includes(q) ||
      r.paymentChannel.toLowerCase().includes(q)
    );
  });

  const exportMainLedgerCsv = () => {
    const header = [
      "Date",
      "Account Code",
      "Account",
      "Source",
      "Description",
      "Reference",
      "Channel",
      "Debit (LKR)",
      "Credit (LKR)",
      "Running Balance (LKR)",
      "Reconciled",
    ];
    const rows = visibleLedger.map((r) => [
      r.date,
      r.accountCode,
      `"${r.accountName}"`,
      r.source,
      `"${r.description.replace(/"/g, '""')}"`,
      r.reference,
      r.paymentChannel,
      r.debit,
      r.credit,
      r.runningBalance,
      r.reconciled ? "Yes" : "No",
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `adaredi-main-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxExp = Math.max(
    1,
    ...(data?.expensesByCategory.map((e) => e.amount) ?? [1])
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sage">
            ADAREDI.COM • Financial Control
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink mt-0.5">
            Finance &amp; Main Ledger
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
            onClick={exportMainLedgerCsv}
            className="erp-btn-secondary text-xs"
          >
            <Download className="w-3.5 h-3.5" /> Export Ledger CSV
          </button>
          <button
            onClick={() => {
              setPayoutSearch("");
              setPayoutModalOpen(true);
            }}
            className="erp-btn-secondary text-xs text-sage border-sage/40 hover:bg-sage-light/30"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Payout Complete (COD)
          </button>
          <button
            onClick={() => {
              setFailedSearch("");
              setFailedModalOpen(true);
            }}
            className="erp-btn-secondary text-xs text-terracotta border-rose-500/30 hover:bg-terracotta-light"
          >
            <AlertTriangle className="w-3.5 h-3.5" /> Order Failed (COD)
          </button>
          <button
            onClick={openCreateModal}
            className="erp-btn-primary text-xs"
          >
            <Plus className="w-4 h-4" /> New Ledger Entry
          </button>
        </div>
      </div>

      {/* Primary View Switcher: P&L Overview | Main Ledger */}
      <div className="flex items-center gap-1.5 bg-cream border border-sand p-1 rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("overview")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
            activeTab === "overview"
              ? "bg-sage text-white shadow-sm"
              : "text-muted hover:text-ink"
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          P&amp;L Overview
        </button>
        <button
          onClick={() => setActiveTab("ledger")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
            activeTab === "ledger"
              ? "bg-sage text-white shadow-sm"
              : "text-muted hover:text-ink"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          Main Ledger ({data?.mainLedger.length ?? 0})
        </button>
      </div>

      {/* TAB 1: P&L OVERVIEW */}
      {activeTab === "overview" && data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="erp-card p-5">
              <div className="flex items-center justify-between text-xs text-muted font-medium">
                <span>Business Net Profit (Final P&amp;L)</span>
                <span className="p-2 rounded-xl bg-sage-light text-sage">
                  <TrendingUp className="w-4 h-4" />
                </span>
              </div>
              <div
                className={`text-2xl font-bold mt-2 ${
                  data.pnl.finalNetProfit >= 0
                    ? "text-emerald-700"
                    : "text-terracotta"
                }`}
              >
                {formatLKR(data.pnl.finalNetProfit)}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <span>Order Net: {formatLKR(data.pnl.orderNetProfit)}</span>
                <Badge tone={data.pnl.netMarginPct >= 20 ? "emerald" : "amber"}>
                  {data.pnl.netMarginPct}% margin
                </Badge>
              </div>
            </div>

            <div className="erp-card p-5">
              <div className="flex items-center justify-between text-xs text-muted font-medium">
                <span>Order Revenue + Other Income</span>
                <span className="p-2 rounded-xl bg-sky-50 text-sky-700">
                  <Wallet className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-ink mt-2">
                {formatLKR(data.pnl.orderRevenue + data.pnl.otherIncome)}
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted">
                <span>
                  Orders ({data.pnl.ordersCount}):{" "}
                  {formatLKR(data.pnl.orderRevenue)}
                </span>
                <span>Other: {formatLKR(data.pnl.otherIncome)}</span>
              </div>
            </div>

            <div className="erp-card p-5">
              <div className="flex items-center justify-between text-xs text-muted font-medium">
                <span>Operating Expenses</span>
                <span className="p-2 rounded-xl bg-rose-50 text-terracotta">
                  <Receipt className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-terracotta mt-2">
                {formatLKR(data.pnl.operatingExpenses)}
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted">
                <span>Pending Rec.: {data.pnl.unreconciledCount}</span>
                <span>{formatLKR(data.pnl.unreconciledAmount)}</span>
              </div>
            </div>

            <div className="erp-card p-5">
              <div className="flex items-center justify-between text-xs text-muted font-medium">
                <span>Settled Balance (Excl. Pending)</span>
                <span className="p-2 rounded-xl bg-amber-50 text-amber-700">
                  <CreditCard className="w-4 h-4" />
                </span>
              </div>
              <div
                className={`text-2xl font-bold mt-2 ${
                  data.ledgerTotals.settledClosingBalance >= 0
                    ? "text-ink"
                    : "text-terracotta"
                }`}
              >
                {formatLKR(data.ledgerTotals.settledClosingBalance)}
              </div>
              <div className="mt-2 text-[11px] text-muted space-y-0.5">
                <div className="flex justify-between">
                  <span>Settled Net Profit:</span>
                  <span className="font-mono font-semibold text-ink">
                    {formatLKR(data.pnl.settledNetProfit)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Excl. COD / Mintpay / Koko:</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400">
                    -{formatLKR(data.ledgerTotals.totalPendingPayouts)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Predictable COD Payout & Bi-Weekly Friday Schedule */}
          <div className="erp-card p-5 border-sage/40 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Truck className="w-4 h-4 text-sage" />
                  <h2 className="text-base font-bold text-ink">
                    Predictable COD Payout (Royal Express)
                  </h2>
                  <Badge tone="emerald">Every 2 Weeks • Friday</Badge>
                </div>
                <p className="text-xs text-muted mt-0.5">
                  Automatically totals COD orders marked{" "}
                  <span className="font-semibold text-ink">DELIVERED</span> by
                  Royal Express that are awaiting your bi-weekly Friday payout
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {data.codPayoutForecast.deliveredOrdersCount > 0 && (
                  <button
                    type="button"
                    disabled={settlingAllDelivered}
                    onClick={handleSettleAllDeliveredCod}
                    className="erp-btn-primary text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {settlingAllDelivered
                      ? "Settling..."
                      : `Settle ${data.codPayoutForecast.deliveredOrdersCount} Delivered COD`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPayoutSearch("");
                    setPayoutModalOpen(true);
                  }}
                  className="erp-btn-secondary text-xs"
                >
                  Review COD Payouts
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-oat border border-sage/40">
                <div className="text-muted font-medium flex items-center justify-between">
                  <span>Predictable COD Payout (Net)</span>
                  <Badge tone="emerald">
                    {data.codPayoutForecast.deliveredOrdersCount} Delivered
                  </Badge>
                </div>
                <div className="text-2xl font-mono font-bold text-emerald-700 mt-1.5">
                  {formatLKR(data.codPayoutForecast.predictableNetPayout)}
                </div>
                <div className="text-[11px] text-muted mt-1.5 space-y-0.5">
                  <div className="flex justify-between">
                    <span>Gross Delivered COD:</span>
                    <span className="font-mono font-semibold text-ink">
                      {formatLKR(data.codPayoutForecast.predictableGrossCod)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Royal Express Courier Fees:</span>
                    <span className="font-mono text-terracotta">
                      -{formatLKR(data.codPayoutForecast.predictableCourierFees)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-oat border border-sand">
                <div className="text-muted font-medium flex items-center justify-between">
                  <span>In-Transit COD Pipeline</span>
                  <Badge tone="blue">
                    {data.codPayoutForecast.inTransitOrdersCount} Pending
                  </Badge>
                </div>
                <div className="text-xl font-mono font-bold text-ink mt-1.5">
                  {formatLKR(data.codPayoutForecast.inTransitNetPayout)}
                </div>
                <div className="text-[11px] text-muted mt-1.5">
                  Gross COD: {formatLKR(data.codPayoutForecast.inTransitGrossCod)}
                  <div className="mt-0.5">
                    Moves into Predictable Payout once status is DELIVERED
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-oat border border-sand">
                <div className="text-muted font-medium flex items-center justify-between">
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
                <div className="text-base font-bold text-ink mt-2 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-sage shrink-0" />
                  <span>{data.codPayoutForecast.upcomingPayoutLabel}</span>
                </div>
                <div className="text-[11px] text-muted mt-1.5">
                  Predictable Net Profit:{" "}
                  <span className="font-mono font-semibold text-emerald-700">
                    {formatLKR(data.codPayoutForecast.predictableNetProfit)}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-oat border border-sand">
                <div className="text-muted font-medium flex items-center justify-between">
                  <span>Following Payout Friday</span>
                  <Badge tone="slate">+2 Weeks</Badge>
                </div>
                <div className="text-base font-bold text-ink mt-2 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-muted shrink-0" />
                  <span>{data.codPayoutForecast.followingPayoutLabel}</span>
                </div>
                <div className="text-[11px] text-muted mt-1.5">
                  14-day bi-weekly Friday remittance cycle
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="erp-card p-6 lg:col-span-7">
              <h2 className="text-base font-bold text-ink mb-1">
                Payment Channel &amp; Gateway Breakdown
              </h2>
              <p className="text-xs text-muted mb-4">
                Live totals from orders with automatic Koko (12%), Mintpay (10%),
                PayHere (3.3%), and Payable (2.29%) deductions
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-sand text-muted">
                    <tr>
                      <th className="pb-2.5 font-semibold">Payment Method</th>
                      <th className="pb-2.5 font-semibold text-right">Orders</th>
                      <th className="pb-2.5 font-semibold text-right">
                        Gross Total
                      </th>
                      <th className="pb-2.5 font-semibold text-right">
                        Gateway Fee
                      </th>
                      <th className="pb-2.5 font-semibold text-right">
                        Net Receivable
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand/60">
                    {data.byPaymentChannel.map((row) => (
                      <tr key={row.method} className="hover:bg-oat/40">
                        <td className="py-2.5 font-semibold text-ink">
                          {row.label}{" "}
                          <span className="text-[11px] font-normal text-muted">
                            ({row.feePercentLabel})
                          </span>
                        </td>
                        <td className="py-2.5 text-right font-mono text-muted">
                          {row.ordersCount}
                        </td>
                        <td className="py-2.5 text-right font-mono text-ink">
                          {formatLKR(row.grossAmount)}
                        </td>
                        <td className="py-2.5 text-right font-mono text-terracotta">
                          {row.gatewayFees > 0
                            ? `-${formatLKR(row.gatewayFees)}`
                            : "—"}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold text-emerald-700">
                          {formatLKR(row.netAfterFee)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="erp-card p-6 lg:col-span-5">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-base font-bold text-ink">
                  Operating Expenses by Category
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("ledger")}
                  className="text-xs font-semibold text-sage hover:underline"
                >
                  Open Main Ledger →
                </button>
              </div>
              <p className="text-xs text-muted mb-4">
                Fabrics, tailoring, ads, packaging, rent &amp; overhead
              </p>
              {data.expensesByCategory.length === 0 ? (
                <p className="text-xs text-muted py-6">
                  No operating expenses recorded yet. Click{" "}
                  <span className="font-semibold text-ink">
                    New Ledger Entry
                  </span>{" "}
                  to log fabric purchases, ads, or workshop costs.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.expensesByCategory.map((e) => (
                    <div key={e.category}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium text-ink">
                          {CATEGORY_LABELS[e.category as FinanceCategory] ||
                            e.category.replace(/_/g, " ")}
                        </span>
                        <span className="font-mono font-semibold text-ink">
                          {formatLKR(e.amount)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-oat overflow-hidden">
                        <div
                          className="h-full rounded-full bg-sage"
                          style={{
                            width: `${Math.max(8, (e.amount / maxExp) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MAIN LEDGER */}
      {activeTab === "ledger" && (
        <div className="space-y-5">
          {/* Ledger Totals Strip */}
          {data && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="erp-card p-4">
                <div className="text-xs text-muted">Total Credits (Inflow)</div>
                <div className="text-xl font-mono font-bold text-emerald-700 mt-1">
                  +{formatLKR(data.ledgerTotals.totalCredits)}
                </div>
              </div>
              <div className="erp-card p-4">
                <div className="text-xs text-muted">Total Debits (Outflow)</div>
                <div className="text-xl font-mono font-bold text-terracotta mt-1">
                  -{formatLKR(data.ledgerTotals.totalDebits)}
                </div>
              </div>
              <div className="erp-card p-4">
                <div className="text-xs text-muted">
                  Closing Balance (Incl. Pending)
                </div>
                <div
                  className={`text-xl font-mono font-bold mt-1 ${
                    data.ledgerTotals.closingBalance >= 0
                      ? "text-ink"
                      : "text-terracotta"
                  }`}
                >
                  {formatLKR(data.ledgerTotals.closingBalance)}
                </div>
              </div>
              <div className="erp-card p-4 border-sage/40">
                <div className="text-xs font-semibold text-sage">
                  Total Without Pending COD / Mintpay / Koko
                </div>
                <div
                  className={`text-xl font-mono font-bold mt-1 ${
                    data.ledgerTotals.settledClosingBalance >= 0
                      ? "text-emerald-700"
                      : "text-terracotta"
                  }`}
                >
                  {formatLKR(data.ledgerTotals.settledClosingBalance)}
                </div>
                <div className="text-[11px] text-muted mt-1">
                  COD {formatLKR(data.ledgerTotals.pendingCodAmount)} • Mintpay{" "}
                  {formatLKR(data.ledgerTotals.pendingMintpayAmount)} • Koko{" "}
                  {formatLKR(data.ledgerTotals.pendingKokoAmount)}
                </div>
              </div>
            </div>
          )}

          {/* Main Ledger Filter Toolbar */}
          <div className="erp-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1 bg-oat p-1 rounded-xl">
                {[
                  { id: "all", label: "All Sources" },
                  { id: "manual", label: "Manual Entries" },
                  { id: "order", label: "Order Auto-Posts" },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() =>
                      setSourceFilter(s.id as "all" | "manual" | "order")
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      sourceFilter === s.id
                        ? "bg-sage text-white"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-1 bg-oat p-1 rounded-xl">
                {[
                  { id: "all", label: "All" },
                  { id: "credit", label: "Credits (+)" },
                  { id: "debit", label: "Debits (-)" },
                  { id: "pending", label: "Pending" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() =>
                      setFlowFilter(
                        f.id as "all" | "credit" | "debit" | "pending"
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      flowFilter === f.id
                        ? "bg-sage text-white"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-3.5 h-3.5 text-stone absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search account, ref, description..."
                className="erp-input pl-8 py-1.5 text-xs"
              />
            </div>
          </div>

          {/* Main Ledger Table */}
          <div className="erp-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-oat/70 border-b border-sand text-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Account</th>
                    <th className="px-4 py-3 font-semibold">
                      Description &amp; Ref
                    </th>
                    <th className="px-4 py-3 font-semibold">Channel</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Debit (-)
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Credit (+)
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Balance
                    </th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand/60">
                  {loading && !data ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-8 text-center text-muted"
                      >
                        Loading main ledger...
                      </td>
                    </tr>
                  ) : visibleLedger.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-8 text-center text-muted"
                      >
                        No matching ledger entries found.
                      </td>
                    </tr>
                  ) : (
                    visibleLedger.map((row) => {
                      const manualTxn =
                        row.source === "manual" && row.transactionId
                          ? data?.transactions.find(
                              (t) => t.id === row.transactionId
                            )
                          : undefined;
                      return (
                        <tr key={row.rowKey} className="hover:bg-oat/40">
                          <td className="px-4 py-3 whitespace-nowrap text-muted">
                            {formatDate(row.date)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-mono text-[11px] font-bold text-sage">
                              {row.accountCode}
                            </div>
                            <div className="text-ink font-medium">
                              {row.accountName}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-ink">
                              {row.description}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="font-mono text-[11px] text-muted">
                                {row.reference}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-oat border border-sand text-muted uppercase">
                                {row.source}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge tone="slate">{row.paymentChannel}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-terracotta whitespace-nowrap">
                            {row.debit > 0 ? formatLKR(row.debit) : "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                            {row.credit > 0 ? formatLKR(row.credit) : "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-ink whitespace-nowrap">
                            {formatLKR(row.runningBalance)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {row.source === "manual" && row.transactionId ? (
                              <button
                                type="button"
                                onClick={() =>
                                  toggleReconciled(
                                    row.transactionId!,
                                    row.reconciled
                                  )
                                }
                                title="Click to toggle reconciliation"
                              >
                                {row.reconciled ? (
                                  <Badge tone="emerald">
                                    <CheckCircle2 className="w-3 h-3 mr-1" />
                                    Reconciled
                                  </Badge>
                                ) : (
                                  <Badge tone="amber">
                                    <Clock className="w-3 h-3 mr-1" />
                                    Pending
                                  </Badge>
                                )}
                              </button>
                            ) : row.reconciled ? (
                              <Badge tone="emerald">Settled</Badge>
                            ) : row.paymentMethod === "cod" && row.orderId ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleMarkCodPayoutComplete(
                                    row.orderId!,
                                    row.reference,
                                    row.credit
                                  )
                                }
                                title="Click to mark COD payout complete"
                              >
                                <Badge tone="amber">
                                  <Clock className="w-3 h-3 mr-1" />
                                  COD Pending • Mark Paid
                                </Badge>
                              </button>
                            ) : (
                              <Badge tone="amber">
                                {row.paymentChannel} Pending
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {manualTxn ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(manualTxn)}
                                  className="p-1.5 rounded-lg border border-sand hover:bg-oat text-ink"
                                  title="Edit ledger entry"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDelete(
                                      manualTxn.id,
                                      manualTxn.description,
                                      manualTxn.amount
                                    )
                                  }
                                  className="p-1.5 rounded-lg border border-sand hover:bg-terracotta-light text-terracotta"
                                  title="Delete ledger entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : row.orderId ? (
                              <Link
                                href={`/orders/${row.orderId}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-sand hover:bg-oat text-xs font-semibold text-sage"
                              >
                                Order <ExternalLink className="w-3 h-3" />
                              </Link>
                            ) : null}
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
      )}

      {/* COD Payout Complete Selector Modal */}
      {payoutModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setPayoutModalOpen(false)}
        >
          <div
            className="bg-cream rounded-2xl max-w-2xl w-full p-6 border border-sand shadow-soft space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-ink flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-sage" />
                  Mark COD Order Payout Complete
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Select a COD order whose courier remittance has been received
                  to move it from Pending COD into your Settled Balance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayoutModalOpen(false)}
                className="p-1 text-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {data && (
              <div className="p-3 rounded-xl bg-oat border border-sage/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-ink">
                    Predictable COD Payout ({data.codPayoutForecast.deliveredOrdersCount} Delivered):
                  </span>{" "}
                  <span className="font-mono font-bold text-emerald-700">
                    {formatLKR(data.codPayoutForecast.predictableNetPayout)} net
                  </span>{" "}
                  <span className="text-muted">
                    ({formatLKR(data.codPayoutForecast.predictableGrossCod)} gross) • Next Friday:{" "}
                    {data.codPayoutForecast.upcomingPayoutLabel}
                  </span>
                </div>
                {data.codPayoutForecast.deliveredOrdersCount > 0 && (
                  <button
                    type="button"
                    disabled={settlingAllDelivered}
                    onClick={handleSettleAllDeliveredCod}
                    className="erp-btn-primary text-xs py-1.5 shrink-0"
                  >
                    {settlingAllDelivered
                      ? "Settling..."
                      : `Settle All Delivered (${data.codPayoutForecast.deliveredOrdersCount})`}
                  </button>
                )}
              </div>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={payoutSearch}
                onChange={(e) => setPayoutSearch(e.target.value)}
                placeholder="Search pending COD order no, waybill, customer, district..."
                className="erp-input pl-8 py-2 text-xs"
              />
            </div>

            <div className="max-h-80 overflow-y-auto space-y-2">
              {(data?.activeCodOrders ?? [])
                .filter((o) => !o.payoutCompleted)
                .filter((o) => {
                  const pq = payoutSearch.trim().toLowerCase();
                  if (!pq) return true;
                  return (
                    (o.orderNo || "").toLowerCase().includes(pq) ||
                    (o.waybillNo || "").toLowerCase().includes(pq) ||
                    o.customerName.toLowerCase().includes(pq) ||
                    o.district.toLowerCase().includes(pq)
                  );
                })
                .map((o) => {
                  const ref = o.orderNo || o.waybillNo || `#${o.id}`;
                  const cf = getCurfoxStatusInfo(o);
                  return (
                    <div
                      key={o.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-oat border border-sand"
                    >
                      <div className="text-xs min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-ink">
                            {ref}
                            {o.waybillNo && o.orderNo ? ` • WB: ${o.waybillNo}` : ""}
                          </span>
                          <Badge tone={cf.tone}>{cf.label}</Badge>
                          {o.isDelivered && (
                            <Badge tone="emerald">Predictable Payout</Badge>
                          )}
                        </div>
                        <div className="text-ink font-medium truncate">
                          {o.customerName} ({o.district})
                        </div>
                        <div className="text-muted text-[11px]">
                          {formatDate(o.createdAt)} • Net Bank Payout:{" "}
                          <span className="font-mono font-bold text-emerald-700">
                            {formatLKR(o.netBankPayout)}
                          </span>{" "}
                          (Gross COD: {formatLKR(o.codValue)}, Fee:{" "}
                          {formatLKR(o.deliveryCharge)})
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={markingPayoutId === o.id}
                        onClick={() =>
                          handleMarkCodPayoutComplete(o.id, ref, o.codValue)
                        }
                        className="erp-btn-primary text-xs shrink-0"
                      >
                        {markingPayoutId === o.id
                          ? "Updating..."
                          : `Payout Complete (${formatLKR(o.codValue)})`}
                      </button>
                    </div>
                  );
                })}
              {(data?.activeCodOrders ?? []).filter((o) => !o.payoutCompleted)
                .length === 0 && (
                <div className="text-xs text-muted text-center py-8">
                  All active COD orders have completed payouts.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* COD Order Failed Selector Modal */}
      {failedModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setFailedModalOpen(false)}
        >
          <div
            className="bg-cream rounded-2xl max-w-2xl w-full p-6 border border-sand shadow-soft space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-ink flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-terracotta" />
                  Select Failed COD Order
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Selecting a failed COD order removes it from Pending COD and
                  automatically deducts its courier charge from your Main Ledger
                  and Profit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFailedModalOpen(false)}
                className="p-1 text-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={failedSearch}
                onChange={(e) => setFailedSearch(e.target.value)}
                placeholder="Search COD order no, waybill, customer, district..."
                className="erp-input pl-8 py-2 text-xs"
              />
            </div>

            <div className="max-h-80 overflow-y-auto space-y-2">
              {(data?.activeCodOrders ?? [])
                .filter((o) => {
                  const fq = failedSearch.trim().toLowerCase();
                  if (!fq) return true;
                  return (
                    (o.orderNo || "").toLowerCase().includes(fq) ||
                    (o.waybillNo || "").toLowerCase().includes(fq) ||
                    o.customerName.toLowerCase().includes(fq) ||
                    o.district.toLowerCase().includes(fq)
                  );
                })
                .map((o) => {
                  const ref = o.orderNo || o.waybillNo || `#${o.id}`;
                  const cf = getCurfoxStatusInfo(o);
                  return (
                    <div
                      key={o.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-oat border border-sand"
                    >
                      <div className="text-xs min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-ink">
                            {ref}
                            {o.waybillNo && o.orderNo ? ` • WB: ${o.waybillNo}` : ""}
                          </span>
                          <Badge tone={cf.tone}>{cf.label}</Badge>
                        </div>
                        <div className="text-ink font-medium truncate">
                          {o.customerName} ({o.district})
                        </div>
                        <div className="text-muted text-[11px]">
                          {formatDate(o.createdAt)} • COD:{" "}
                          {formatLKR(o.codValue)} • Courier Loss:{" "}
                          <span className="font-mono font-bold text-terracotta">
                            -{formatLKR(o.deliveryCharge)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={markingFailedId === o.id}
                        onClick={() =>
                          handleMarkCodFailed(o.id, ref, o.deliveryCharge)
                        }
                        className="px-3.5 py-2 rounded-xl bg-terracotta text-white hover:bg-terracotta-dark disabled:opacity-50 text-xs font-semibold shrink-0 transition"
                      >
                        {markingFailedId === o.id
                          ? "Deducting..."
                          : `Mark Failed (-${formatLKR(o.deliveryCharge)})`}
                      </button>
                    </div>
                  );
                })}
              {(data?.activeCodOrders ?? []).length === 0 && (
                <div className="text-xs text-muted text-center py-8">
                  No active COD orders available to mark as failed.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Ledger Entry Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-cream rounded-2xl max-w-lg w-full p-6 border border-sand shadow-soft"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-ink">
                {editingId !== null
                  ? `Edit Main Ledger Entry #${editingId}`
                  : "New Main Ledger Entry"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mb-3 p-3 rounded-xl bg-terracotta-light text-terracotta text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">
                    Entry Type (Debit / Credit)
                  </label>
                  <select
                    value={form.type}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        type: e.target.value as "income" | "expense",
                      })
                    }
                    className="erp-input"
                  >
                    <option value="expense">Debit — Expense (-)</option>
                    <option value="income">Credit — Income (+)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">
                    Ledger Account / Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        category: e.target.value as FinanceCategory,
                      })
                    }
                    className="erp-input"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">
                    Payment Channel
                  </label>
                  <select
                    value={form.paymentChannel}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        paymentChannel: e.target.value as FinanceChannel,
                      })
                    }
                    className="erp-input"
                  >
                    {CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold block mb-1">Description *</label>
                <input
                  required
                  placeholder="e.g., Pettah Cotton fabric roll purchase / Meta Ads"
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  className="erp-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Reference #</label>
                  <input
                    placeholder="Invoice / Receipt #"
                    value={form.reference}
                    onChange={(e) =>
                      setForm({ ...form, reference: e.target.value })
                    }
                    className="erp-input font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">
                    Amount (LKR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="erp-input font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold block mb-1">Notes</label>
                <input
                  placeholder="Optional memo..."
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="erp-input"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.reconciled}
                  onChange={(e) =>
                    setForm({ ...form, reconciled: e.target.checked })
                  }
                  className="rounded border-sand text-sage focus:ring-sage"
                />
                <span>Mark as reconciled (settled in bank/cash)</span>
              </label>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="erp-btn-primary"
                >
                  {saving
                    ? "Saving..."
                    : editingId !== null
                      ? "Update Entry"
                      : "Post to Ledger"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
