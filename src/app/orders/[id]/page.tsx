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
  MessageSquare,
  Send,
} from "lucide-react";
import { getCurfoxStatusInfo } from "@/lib/curfox-status";
import {
  formatDesignCodeBadge,
  formatDesignLabel,
} from "@/lib/design-code";
import { formatDateTime, formatLKR } from "@/lib/format";
import { getPaymentMethodConfig } from "@/lib/payment";
import { Badge } from "@/components/ui/Badge";
import type {
  CatalogDesign,
  CurfoxTrackingEvent,
  CustomerOrder,
  OrderStatus,
} from "@/server/types";

export default function OrderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params.id || "");

  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [catalogDesigns, setCatalogDesigns] = useState<CatalogDesign[]>([]);
  const [waybillDraft, setWaybillDraft] = useState("");
  const [savingWaybill, setSavingWaybill] = useState(false);
  const [tracking, setTracking] = useState<CurfoxTrackingEvent[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [smsDraft, setSmsDraft] = useState("");
  const [smsSenderId, setSmsSenderId] = useState("ADAREDI.COM");
  const [smsRecipient, setSmsRecipient] = useState<string | null>(null);
  const [sendingSms, setSendingSms] = useState(false);
  const [smsFeedback, setSmsFeedback] = useState<string | null>(null);

  const loadSmsPreview = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${id}/sms/shipped`);
      if (res.ok) {
        const info = await res.json();
        setSmsDraft(String(info.previewMessage || ""));
        if (info.senderId) setSmsSenderId(String(info.senderId));
        setSmsRecipient(info.recipient ? String(info.recipient) : null);
      }
    } catch {
      // ignore preview error
    }
  }, [id]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/orders/${id}`);
    if (res.ok) {
      const loaded = (await res.json()) as CustomerOrder;
      setOrder(loaded);
      setWaybillDraft(loaded.waybillNo || "");
    }
  }, [id]);

  useEffect(() => {
    load();
    loadSmsPreview();
    fetch("/api/designs")
      .then((r) => r.json())
      .then((list) =>
        setCatalogDesigns(Array.isArray(list) ? (list as CatalogDesign[]) : [])
      )
      .catch(() => {});
    loadSmsPreview();
  }, [load, loadSmsPreview]);

  const handleSaveWaybill = async () => {
    if (!order) return null;
    const trimmed = waybillDraft.trim();
    setSavingWaybill(true);
    setMessage("");
    try {
      const res = await fetch(`/api/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ waybillNo: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Failed to save Waybill ID");
        return null;
      }
      setOrder(data);
      setWaybillDraft(data.waybillNo || "");
      setMessage(
        trimmed
          ? `Saved Royal Express Waybill ID: ${trimmed}`
          : "Cleared Waybill ID"
      );
      return data as CustomerOrder;
    } finally {
      setSavingWaybill(false);
    }
  };

  const handleSyncCurfox = async () => {
    const trimmedWb = waybillDraft.trim();
    if (!trimmedWb) {
      setMessage(
        "Enter a Royal Express Waybill ID below before pushing to Royal Express."
      );
      return;
    }

    setSyncing(true);
    setMessage("");
    try {
      if (order && trimmedWb !== (order.waybillNo || "")) {
        const wbRes = await fetch(`/api/orders/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ waybillNo: trimmedWb }),
        });
        const wbData = await wbRes.json();
        if (!wbRes.ok) {
          setMessage(wbData.error || "Failed to save Waybill ID");
          return;
        }
        setOrder(wbData);
      }

      const res = await fetch(`/api/orders/${id}/curfox/sync`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok) {
        setOrder(data);
        setWaybillDraft(data.waybillNo || "");
        setMessage(data.curfoxSyncMessage || "Sync request completed.");
      } else {
        setMessage(data.error || "Curfox sync failed");
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleRefreshTracking = useCallback(
    async (silent = false) => {
      setTrackingLoading(true);
      if (!silent) setMessage("");
      try {
        const res = await fetch(`/api/orders/${id}/curfox/tracking`);
        const data = await res.json();
        if (res.ok) {
          setTracking(Array.isArray(data) ? data : []);
          await load();
        } else if (!silent) {
          setMessage(data.error || "Could not refresh tracking");
        }
      } finally {
        setTrackingLoading(false);
      }
    },
    [id, load]
  );

  useEffect(() => {
    if (order?.waybillNo && order.waybillNo.trim().length > 0) {
      handleRefreshTracking(true);
    }
    // Only auto-sync live tracking once when the order's waybill is first loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, order?.waybillNo]);

  const handleStatusChange = async (nextStatus: OrderStatus) => {
    if (!order) return;
    const res = await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderStatus: nextStatus }),
    });
    if (res.ok) {
      setOrder(await res.json());
    }
  };

  const handleToggleShipped = async () => {
    if (!order) return;
    const res = await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shipped: !order.shipped }),
    });
    if (res.ok) {
      setOrder(await res.json());
    }
  };

  const handleSendShippedSms = async (confirmOnResend = false) => {
    if (!order || sendingSms) return;
    if (
      confirmOnResend &&
      order.shippedSmsStatus === "SENT" &&
      !window.confirm(
        `Shipped SMS was already sent to ${order.customerName} (${order.primaryPhone}). Resend SMS?`
      )
    ) {
      return;
    }
    setSendingSms(true);
    setSmsFeedback(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/sms/shipped`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: smsDraft.trim() || undefined }),
      });
      const data = await res.json();
      if (data.order) {
        setOrder(data.order as CustomerOrder);
      }
      if (res.ok && data.smsSent) {
        setSmsFeedback(
          `SMS sent successfully (${data.order?.shippedSmsMessage || order.primaryPhone}).`
        );
      } else {
        setSmsFeedback(
          `SMS failed: ${data.smsError || data.error || "Could not send SMS"}`
        );
      }
    } finally {
      setSendingSms(false);
    }
  };

  const handlePayoutComplete = async () => {
    if (!order) return;
    const res = await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payoutCompleted: true }),
    });
    if (res.ok) {
      setOrder(await res.json());
    }
  };

  const handleDelete = async () => {
    if (!order) return;
    const label = order.orderNo || order.waybillNo || `#${order.id}`;
    if (!window.confirm(`Delete order ${label}?`)) return;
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
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold font-mono text-ink">
              {order.orderNo || order.waybillNo || `Order #${order.id}`}
            </h1>
            {order.waybillNo ? (
              <Badge tone="blue">Waybill: {order.waybillNo}</Badge>
            ) : (
              <Badge tone="amber">Waybill Not Assigned</Badge>
            )}
            {(() => {
              const cf = getCurfoxStatusInfo(order);
              return (
                <Badge tone={cf.tone}>
                  <Truck className="w-3 h-3 mr-1" />
                  {cf.label}
                </Badge>
              );
            })()}
            {order.shippedSmsStatus === "SENT" && (
              <Badge tone="blue">
                <MessageSquare className="w-3 h-3 mr-1" />
                Shipped SMS Sent
              </Badge>
            )}
            {order.shippedSmsStatus === "FAILED" && (
              <Badge tone="rose">
                <MessageSquare className="w-3 h-3 mr-1" />
                Shipped SMS Failed
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted mt-0.5">
            Created {formatDateTime(order.createdAt)} • ERP ID #{order.id}
            {order.orderNo ? ` • Order No: ${order.orderNo}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(order.orderStatus || "ACTIVE") === "ACTIVE" &&
            (!order.shipped ? (
              <button
                type="button"
                onClick={handleToggleShipped}
                className="erp-btn-primary text-xs py-1.5"
              >
                Mark as Shipped
              </button>
            ) : (
              <button
                type="button"
                onClick={handleToggleShipped}
                title="Click to unmark shipped"
              >
                <Badge tone="emerald">
                  Shipped
                  {order.shippedAt ? ` • ${formatDateTime(order.shippedAt)}` : ""}
                </Badge>
              </button>
            ))}
          {(order.orderStatus || "ACTIVE") === "ACTIVE" && (
            <button
              type="button"
              onClick={() => handleSendShippedSms(true)}
              disabled={sendingSms}
              className="erp-btn-secondary text-xs py-1.5 border-sage/40 text-sage hover:bg-sage-light/30"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingSms
                ? "Sending SMS..."
                : order.shippedSmsStatus === "SENT"
                  ? "Resend Shipped SMS"
                  : "Send Shipped SMS"}
            </button>
          )}
          {order.paymentMethod === "cod" &&
            (order.orderStatus || "ACTIVE") === "ACTIVE" &&
            (!order.payoutCompleted ? (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `Mark COD Order ${order.orderNo || order.waybillNo || `#${order.id}`} payout as COMPLETE (${formatLKR(order.codValue)})?`
                    )
                  ) {
                    handlePayoutComplete();
                  }
                }}
                className="erp-btn-primary text-xs py-1.5"
              >
                Payout Complete
              </button>
            ) : (
              <Badge tone="emerald">COD Payout Complete</Badge>
            ))}
          {order.paymentMethod === "cod" &&
            (order.orderStatus || "ACTIVE") === "ACTIVE" && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `Mark COD Order ${order.orderNo || order.waybillNo || `#${order.id}`} as FAILED? Courier charge (${formatLKR(order.deliveryCharge)}) will be deducted as a loss from your Main Ledger.`
                    )
                  ) {
                    handleStatusChange("FAILED");
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-terracotta text-white hover:bg-terracotta-dark text-xs font-semibold transition"
              >
                Order Failed
              </button>
            )}
          <select
            value={order.orderStatus || "ACTIVE"}
            onChange={(e) => handleStatusChange(e.target.value as OrderStatus)}
            className="erp-input py-1.5 text-xs w-40 font-semibold"
            title="Order Status"
          >
            <option value="ACTIVE">Status: Active</option>
            <option value="FAILED">Order Failed</option>
            <option value="RETURNED">Returned (RTO)</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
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
                  {order.items.map((it) => {
                    const lowerText = it.beddingDesign.trim().toLowerCase();
                    const matchedDesign = catalogDesigns.find((d) => {
                      const rawCode = d.designCode.trim().toLowerCase();
                      const badgeCode = formatDesignCodeBadge(
                        d.designCode
                      ).toLowerCase();
                      const fullLabel = formatDesignLabel(d).toLowerCase();
                      return (
                        lowerText === fullLabel ||
                        lowerText === rawCode ||
                        lowerText === badgeCode ||
                        lowerText.includes(`(${badgeCode})`)
                      );
                    });
                    return (
                      <tr key={it.id}>
                        <td className="px-4 py-3 font-semibold text-ink">
                          {it.bedsheetType} - {it.bedSize.replace("_", " ")}
                        </td>
                        <td className="px-4 py-3 text-muted">
                          <div className="flex items-center gap-2.5">
                            {matchedDesign && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={matchedDesign.imageUrl}
                                alt={matchedDesign.designCode}
                                className="w-9 h-9 rounded-lg object-cover border border-sand shrink-0"
                              />
                            )}
                            <div>
                              <div className="text-ink font-medium">
                                {it.beddingDesign}
                              </div>
                              {matchedDesign && (
                                <div className="text-[10px] text-muted">
                                  {matchedDesign.collectionName}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          {it.quantity}
                        </td>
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
                    );
                  })}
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
                  onClick={() => handleRefreshTracking(false)}
                  disabled={trackingLoading || !order.waybillNo}
                  className="erp-btn-secondary text-xs disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${trackingLoading ? "animate-spin" : ""}`}
                  />
                  {trackingLoading ? "Syncing Status..." : "Sync Status & Tracking"}
                </button>
              </div>
            </div>

            {/* Live Royal Express Status Summary Banner */}
            {(() => {
              const cf = getCurfoxStatusInfo(order);
              return (
                <div className="p-3.5 rounded-xl bg-oat border border-sand flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-muted font-semibold">
                      Live Royal Express Status:
                    </span>
                    <Badge tone={cf.tone}>
                      <Truck className="w-3 h-3 mr-1" />
                      {cf.label}
                    </Badge>
                    {order.waybillNo && (
                      <span className="font-mono font-semibold text-ink">
                        WB: {order.waybillNo}
                      </span>
                    )}
                  </div>
                  {order.curfoxSyncedAt && (
                    <span className="text-[11px] text-muted">
                      Synced {formatDateTime(order.curfoxSyncedAt)}
                    </span>
                  )}
                </div>
              );
            })()}

            <div className="p-3.5 rounded-xl bg-oat/70 border border-sand flex flex-col sm:flex-row sm:items-end gap-3 text-xs">
              <div className="flex-1">
                <label className="font-semibold text-ink block mb-1">
                  Royal Express Waybill ID
                </label>
                <input
                  value={waybillDraft}
                  onChange={(e) => setWaybillDraft(e.target.value)}
                  placeholder="Scan or enter courier waybill barcode (e.g. RE12345678)"
                  className="erp-input font-mono py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveWaybill}
                disabled={
                  savingWaybill || waybillDraft.trim() === (order.waybillNo || "")
                }
                className="erp-btn-secondary text-xs py-2 disabled:opacity-50"
              >
                {savingWaybill ? "Saving..." : "Save Waybill ID"}
              </button>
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
                      <div>{ev.dateTime ? formatDateTime(ev.dateTime) : "-"}</div>
                      <div>{ev.dateTimeAgo}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Customer Shipped SMS Notification (Text.lk) */}
          <div className="erp-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-sage" />
                <div>
                  <h2 className="text-base font-bold text-ink">
                    Customer Shipped SMS (Text.lk)
                  </h2>
                  <p className="text-xs text-muted">
                    Send an Order Shipped SMS manually to the customer primary
                    phone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSendShippedSms(true)}
                disabled={sendingSms}
                className="erp-btn-primary text-xs"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingSms
                  ? "Sending SMS..."
                  : order.shippedSmsStatus === "SENT"
                    ? "Resend Shipped SMS"
                    : "Send Shipped SMS"}
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-oat border border-sand flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-muted font-semibold">Recipient:</span>
                <span className="font-mono font-bold text-ink">
                  {smsRecipient || order.primaryPhone}
                </span>
                <span className="text-muted">from</span>
                <Badge tone="slate">{smsSenderId}</Badge>
                {order.shippedSmsStatus === "SENT" ? (
                  <Badge tone="emerald">SMS Sent</Badge>
                ) : order.shippedSmsStatus === "FAILED" ? (
                  <Badge tone="rose">SMS Failed</Badge>
                ) : (
                  <Badge tone="slate">Not Sent Yet</Badge>
                )}
              </div>
              {order.shippedSmsSentAt && (
                <span className="text-[11px] text-muted">
                  Sent {formatDateTime(order.shippedSmsSentAt)}
                </span>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-ink">
                  Shipped SMS Message
                </label>
                <span className="text-[11px] text-muted font-mono">
                  {smsDraft.length} chars (
                  {Math.max(1, Math.ceil(smsDraft.length / 160))} SMS)
                </span>
              </div>
              <textarea
                rows={3}
                value={smsDraft}
                onChange={(e) => setSmsDraft(e.target.value)}
                className="erp-input text-xs"
              />
            </div>

            {order.shippedSmsMessage && (
              <div className="text-xs p-3 rounded-xl bg-oat border border-sand text-ink">
                {order.shippedSmsMessage}
              </div>
            )}
            {smsFeedback && (
              <div className="text-xs p-3 rounded-xl bg-sage-light/30 border border-sage/30 text-ink">
                {smsFeedback}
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
              <span className="text-muted">Payment Method</span>
              <span className="font-semibold text-ink">
                {getPaymentMethodConfig(order.paymentMethod).shortLabel}
              </span>
            </div>
            {(order.advancePayment ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-muted">Advance Payment Paid</span>
                <span className="font-mono font-bold text-sage">
                  {formatLKR(order.advancePayment)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted">
                {(order.advancePayment ?? 0) > 0
                  ? "Remaining COD Value"
                  : "COD Value"}
              </span>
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
            <div className="flex justify-between">
              <span className="text-muted">
                Payment Fee ({getPaymentMethodConfig(order.paymentMethod).feePercentLabel})
              </span>
              <span className="font-mono text-terracotta">
                -{formatLKR(order.paymentGatewayFee ?? 0)}
              </span>
            </div>
            {(order.orderStatus === "RETURNED" ||
              order.orderStatus === "CANCELLED" ||
              order.orderStatus === "FAILED") && (
              <div className="p-3 rounded-xl bg-terracotta-light border border-rose-500/30 text-terracotta text-xs font-medium">
                {order.orderStatus === "FAILED"
                  ? "Failed COD"
                  : order.orderStatus === "RETURNED"
                    ? "Returned"
                    : "Cancelled"}{" "}
                order - Courier charge ({formatLKR(order.deliveryCharge)})
                deducted as loss from profit &amp; Main Ledger.
              </div>
            )}
            <div className="flex justify-between items-center pt-3 border-t border-sand">
              <span className="text-sm font-bold text-ink">Net Profit</span>
              <span
                className={`text-xl font-mono font-bold ${
                  order.netProfit < 0 ? "text-terracotta" : "text-emerald-700"
                }`}
              >
                {formatLKR(order.netProfit)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
