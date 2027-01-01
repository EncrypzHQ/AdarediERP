"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2, ArrowLeft, Truck, Calculator } from "lucide-react";
import {
  formatDesignCodeBadge,
  formatDesignLabel,
} from "@/lib/design-code";
import { formatLKR, SRI_LANKA_DISTRICTS } from "@/lib/format";
import {
  calculatePaymentGatewayFee,
  getPaymentMethodConfig,
  PAYMENT_METHODS,
  type PaymentMethod,
} from "@/lib/payment";
import type {
  BedSize,
  BedsheetType,
  CatalogDesign,
  CurfoxCity,
  CustomerOrder,
  FabricTier,
  OrderItem,
} from "@/server/types";

interface PricingPayload {
  sellingPrices: Record<BedsheetType, Record<BedSize, number>>;
  unitProfits: Record<BedsheetType, Record<BedSize, number>>;
  fullCottonSellingPrices: Record<BedsheetType, Record<BedSize, number>>;
  fullCottonUnitProfits: Record<BedsheetType, Record<BedSize, number>>;
  pillowcaseSellingPrice: number;
  pillowcaseUnitProfit: number;
}

interface FormLineItem {
  fabricTier: FabricTier;
  bedsheetType: BedsheetType;
  bedSize: BedSize;
  beddingDesign: string;
  quantity: number;
  pillowcaseQuantity: number;
}

const FULL_COTTON_SIZE_LABELS: Record<BedSize, string> = {
  SINGLE: 'Single (6x3 ft - 100"x60")',
  DOUBLE: 'Double (6x4 ft - 100"x72")',
  QUEEN: 'Queen (6x5 ft - 100"x90")',
  KING: 'King (6x6 ft - 100"x100")',
  SUPER_KING: 'Super King (6x7 ft - 100"x110")',
};

const TWILL_SIZE_LABELS: Record<BedSize, string> = {
  SINGLE: "Single",
  DOUBLE: "Double",
  QUEEN: "Queen",
  KING: "King",
  SUPER_KING: "Super King",
};

function detectFabricTierFromText(text?: string | null): FabricTier | null {
  const clean = (text || "").trim();
  if (!clean) return null;
  if (
    /\bfc\s*-\s*[a-z0-9]+/i.test(clean) ||
    /\bfull(?:y)?\s+cotton\b/i.test(clean) ||
    /\b100%\s*cotton\b/i.test(clean)
  ) {
    return "FULL_COTTON";
  }
  if (/\btc\s*-\s*[a-z0-9]+/i.test(clean) || /\btwill\b/i.test(clean)) {
    return "TWILL";
  }
  return null;
}

function inferExistingItemFabricTier(it: OrderItem): FabricTier {
  const fromDesign = detectFabricTierFromText(it.beddingDesign);
  if (fromDesign) return fromDesign;
  const p = it.unitSellingPrice;
  if (it.bedsheetType === "FLAT") {
    if (
      (it.bedSize === "SINGLE" && p >= 1800) ||
      (it.bedSize === "DOUBLE" && p >= 2000) ||
      (it.bedSize === "QUEEN" && p >= 2250) ||
      (it.bedSize === "KING" && p >= 2500) ||
      (it.bedSize === "SUPER_KING" && p >= 2700)
    ) {
      return "FULL_COTTON";
    }
  } else if (it.bedsheetType === "FITTED") {
    if (
      (it.bedSize === "SINGLE" && p >= 2150) ||
      (it.bedSize === "DOUBLE" && p >= 2400) ||
      (it.bedSize === "QUEEN" && p >= 2650) ||
      (it.bedSize === "KING" && p >= 2900) ||
      (it.bedSize === "SUPER_KING" && p >= 3100)
    ) {
      return "FULL_COTTON";
    }
  }
  return "TWILL";
}

const DELIVERY_FREE_LIMIT = 400;

function toLocalYmd(input?: string | Date | null): string {
  const d = input ? new Date(input) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const yyyy = safe.getFullYear();
  const mm = String(safe.getMonth() + 1).padStart(2, "0");
  const dd = String(safe.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function OrderFormClient({
  existingOrder,
}: {
  existingOrder?: CustomerOrder;
}) {
  const router = useRouter();
  const isEdit = Boolean(existingOrder);

  const [pricing, setPricing] = useState<PricingPayload | null>(null);
  const [orderDate, setOrderDate] = useState(() =>
    toLocalYmd(existingOrder?.createdAt)
  );
  const [orderNo, setOrderNo] = useState(existingOrder?.orderNo ?? "");
  const [waybillNo, setWaybillNo] = useState(existingOrder?.waybillNo ?? "");
  const [customerName, setCustomerName] = useState(
    existingOrder?.customerName ?? ""
  );
  const [primaryPhone, setPrimaryPhone] = useState(
    existingOrder?.primaryPhone ?? ""
  );
  const [secondaryPhone, setSecondaryPhone] = useState(
    existingOrder?.secondaryPhone ?? ""
  );
  const [address, setAddress] = useState(existingOrder?.address ?? "");
  const [nearestCity, setNearestCity] = useState(
    existingOrder?.nearestCity ?? ""
  );
  const [district, setDistrict] = useState(existingOrder?.district ?? "Colombo");
  const [weight, setWeight] = useState(
    existingOrder?.weight ? String(existingOrder.weight) : "1"
  );
  const [deliveryCharge, setDeliveryCharge] = useState(
    existingOrder ? String(existingOrder.deliveryCharge) : "400"
  );
  const [discount, setDiscount] = useState(
    existingOrder ? String(existingOrder.discount) : "0"
  );
  const [advancePayment, setAdvancePayment] = useState(
    existingOrder ? String(existingOrder.advancePayment ?? 0) : "0"
  );
  const [codValue, setCodValue] = useState(() => {
    if (!existingOrder) return "";
    const cfg = getPaymentMethodConfig(existingOrder.paymentMethod ?? "cod");
    const expected = cfg.isPrepaid
      ? 0
      : Math.max(
          0,
          existingOrder.totalSellingPrice -
            existingOrder.discount +
            existingOrder.deliveryCharge -
            (existingOrder.advancePayment ?? 0)
        );
    return Math.abs(existingOrder.codValue - expected) > 0.01
      ? String(existingOrder.codValue)
      : "";
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    existingOrder?.paymentMethod ?? "cod"
  );
  const [pushToCurfox, setPushToCurfox] = useState(true);

  const [items, setItems] = useState<FormLineItem[]>(
    existingOrder?.items?.length
      ? existingOrder.items.map((it) => ({
          fabricTier: inferExistingItemFabricTier(it),
          bedsheetType: it.bedsheetType,
          bedSize: it.bedSize,
          beddingDesign: it.beddingDesign,
          quantity: it.quantity,
          pillowcaseQuantity: it.pillowcaseQuantity,
        }))
      : [
          {
            fabricTier: "TWILL",
            bedsheetType: "FITTED",
            bedSize: "QUEEN",
            beddingDesign: "",
            quantity: 1,
            pillowcaseQuantity: 0,
          },
        ]
  );

  const [citySuggestions, setCitySuggestions] = useState<CurfoxCity[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const [catalogDesigns, setCatalogDesigns] = useState<CatalogDesign[]>([]);
  const [activeDesignRow, setActiveDesignRow] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/orders/pricing")
      .then((r) => r.json())
      .then((data) => setPricing(data))
      .catch(() => {});
    fetch("/api/designs")
      .then((r) => r.json())
      .then((list) =>
        setCatalogDesigns(Array.isArray(list) ? (list as CatalogDesign[]) : [])
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (nearestCity.trim().length < 2) {
      setCitySuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/curfox/cities?q=${encodeURIComponent(nearestCity.trim())}`)
        .then((r) => r.json())
        .then((list) => setCitySuggestions(Array.isArray(list) ? list : []))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [nearestCity]);

  const computed = useMemo(() => {
    const pcSell = pricing?.pillowcaseSellingPrice ?? 220;
    const pcProf = pricing?.pillowcaseUnitProfit ?? 125;

    let totalSelling = 0;
    let grossProfit = 0;

    const lineDetails = items.map((it) => {
      const priceTable =
        it.fabricTier === "FULL_COTTON"
          ? pricing?.fullCottonSellingPrices
          : pricing?.sellingPrices;
      const profitTable =
        it.fabricTier === "FULL_COTTON"
          ? pricing?.fullCottonUnitProfits
          : pricing?.unitProfits;
      const unitSell = priceTable?.[it.bedsheetType]?.[it.bedSize] ?? 0;
      const unitProf = profitTable?.[it.bedsheetType]?.[it.bedSize] ?? 0;
      const qty = Math.max(1, Number(it.quantity) || 1);
      const pcQty = Math.max(0, Number(it.pillowcaseQuantity) || 0);
      const lineSelling = unitSell * qty + pcSell * pcQty;
      const lineProfit = unitProf * qty + pcProf * pcQty;
      totalSelling += lineSelling;
      grossProfit += lineProfit;
      return { unitSell, unitProf, lineSelling, lineProfit };
    });

    const disc = Math.max(0, Number(discount) || 0);
    const deliv = Math.max(0, Number(deliveryCharge) || 0);
    const adv = Math.max(0, Number(advancePayment) || 0);
    const delivDeduction = Math.max(0, deliv - DELIVERY_FREE_LIMIT);
    const orderTotalAmount = Math.max(0, totalSelling - disc + deliv);
    const paymentCfg = getPaymentMethodConfig(paymentMethod);
    const paymentGatewayFee = calculatePaymentGatewayFee(
      orderTotalAmount,
      paymentMethod
    );
    const netProfit = Math.max(
      0,
      Math.round((grossProfit - disc - delivDeduction - paymentGatewayFee) * 100) /
        100
    );
    const suggestedCod = paymentCfg.isPrepaid
      ? 0
      : Math.max(0, Math.round((orderTotalAmount - adv) * 100) / 100);

    return {
      lineDetails,
      totalSelling,
      grossProfit,
      delivDeduction,
      orderTotalAmount,
      adv,
      paymentCfg,
      paymentGatewayFee,
      netProfit,
      suggestedCod,
    };
  }, [items, pricing, discount, deliveryCharge, advancePayment, paymentMethod]);

  const updateItem = (idx: number, patch: Partial<FormLineItem>) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        fabricTier: prev[prev.length - 1]?.fabricTier ?? "TWILL",
        bedsheetType: "FLAT",
        bedSize: "QUEEN",
        beddingDesign: "",
        quantity: 1,
        pillowcaseQuantity: 0,
      },
    ]);
  };

  const removeItem = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const todayYmd = toLocalYmd();
      const nowIso = new Date().toISOString();
      let resolvedCreatedAt: string;
      if (
        isEdit &&
        existingOrder?.createdAt &&
        toLocalYmd(existingOrder.createdAt) === orderDate
      ) {
        resolvedCreatedAt = existingOrder.createdAt;
      } else if (
        !isEdit &&
        orderDate === todayYmd &&
        nowIso.slice(0, 10) === orderDate
      ) {
        resolvedCreatedAt = nowIso;
      } else {
        resolvedCreatedAt = `${orderDate}T12:00:00.000Z`;
      }

      const payload = {
        orderNo: orderNo.trim() || null,
        createdAt: resolvedCreatedAt,
        waybillNo: waybillNo.trim(),
        customerName: customerName.trim(),
        primaryPhone: primaryPhone.trim(),
        secondaryPhone: secondaryPhone.trim() || null,
        address: address.trim(),
        nearestCity: nearestCity.trim(),
        district: district.trim(),
        weight: weight ? Number(weight) : null,
        deliveryCharge: Number(deliveryCharge) || 0,
        advancePayment: Math.max(0, Number(advancePayment) || 0),
        discount: Number(discount) || 0,
        paymentMethod,
        codValue:
          codValue !== "" ? Math.max(0, Number(codValue) || 0) : computed.suggestedCod,
        pushToCurfox: !isEdit && pushToCurfox && waybillNo.trim().length > 0,
        items: items.map((it) => ({
          fabricTier: it.fabricTier,
          bedsheetType: it.bedsheetType,
          bedSize: it.bedSize,
          beddingDesign: it.beddingDesign.trim(),
          quantity: Math.max(1, Number(it.quantity) || 1),
          pillowcaseQuantity: Math.max(0, Number(it.pillowcaseQuantity) || 0),
        })),
      };

      const url = isEdit
        ? `/api/orders/${existingOrder!.id}`
        : "/api/orders";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save order");
        return;
      }
      router.push(`/orders/${data.id}`);
    } catch {
      setError("Network error while saving order");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            href="/orders"
            className="text-xs font-semibold text-muted hover:text-ink inline-flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to All Orders
          </Link>
          <h1 className="text-2xl font-bold text-ink">
            {isEdit
              ? `Edit Order ${existingOrder?.orderNo || existingOrder?.waybillNo || `#${existingOrder?.id}`}`
              : "Create New Order"}
          </h1>
        </div>
        <button type="submit" disabled={saving} className="erp-btn-primary text-xs">
          {saving ? "Saving Order..." : isEdit ? "Update Order" : "Save Order"}
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-terracotta-light border border-rose-500/30 text-terracotta text-xs font-medium">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Customer & Shipping + Line Items */}
        <div className="lg:col-span-8 space-y-6">
          <div className="erp-card p-6 space-y-4">
            <h2 className="text-base font-bold text-ink">
              Customer &amp; Courier Details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold">Order Date *</label>
                  {orderDate !== toLocalYmd() && (
                    <button
                      type="button"
                      onClick={() => setOrderDate(toLocalYmd())}
                      className="text-[11px] font-semibold text-sage hover:underline"
                    >
                      Set Today
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  required
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">
                  Order Number (Auto-generated if blank)
                </label>
                <input
                  placeholder="Auto: ORD-YYYYMMDD-XXXX (or Website ADR-...)"
                  value={orderNo}
                  onChange={(e) => setOrderNo(e.target.value)}
                  className="erp-input font-mono"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">
                  Royal Express Waybill ID (Auto-syncs if entered)
                </label>
                <input
                  placeholder="Assign when packing (e.g. RM03374833)"
                  value={waybillNo}
                  onChange={(e) => setWaybillNo(e.target.value)}
                  className="erp-input font-mono"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Customer Name *</label>
                <input
                  required
                  placeholder="Full Name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Primary Phone *</label>
                <input
                  required
                  placeholder="0771234567"
                  value={primaryPhone}
                  onChange={(e) => setPrimaryPhone(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Secondary Phone</label>
                <input
                  placeholder="Optional"
                  value={secondaryPhone}
                  onChange={(e) => setSecondaryPhone(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold block mb-1">Delivery Address *</label>
                <input
                  required
                  placeholder="Street address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div className="relative">
                <label className="font-semibold block mb-1">
                  Nearest City * (Curfox Auto-Suggest)
                </label>
                <input
                  required
                  placeholder="Start typing city (e.g. Kadawatha)"
                  value={nearestCity}
                  onFocus={() => setShowSuggest(true)}
                  onBlur={() => setTimeout(() => setShowSuggest(false), 180)}
                  onChange={(e) => {
                    setNearestCity(e.target.value);
                    setShowSuggest(true);
                  }}
                  className="erp-input"
                />
                {showSuggest && citySuggestions.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-cream border border-sand rounded-xl shadow-soft max-h-48 overflow-y-auto">
                    {citySuggestions.map((c) => (
                      <button
                        type="button"
                        key={`${c.id}-${c.name}`}
                        onMouseDown={() => {
                          setNearestCity(c.name);
                          if (c.stateName) setDistrict(c.stateName);
                          setShowSuggest(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-oat flex justify-between"
                      >
                        <span className="font-semibold text-ink">{c.name}</span>
                        <span className="text-muted">{c.stateName}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="font-semibold block mb-1">District *</label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="erp-input"
                >
                  {SRI_LANKA_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Weight (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">
                  Delivery Charge (LKR)
                </label>
                <input
                  type="number"
                  min="0"
                  value={deliveryCharge}
                  onChange={(e) => setDeliveryCharge(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Discount (LKR)</label>
                <input
                  type="number"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">
                  Advance Payment (LKR)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="0 (deducts from COD)"
                  value={advancePayment}
                  onChange={(e) => {
                    setAdvancePayment(e.target.value);
                    setCodValue("");
                  }}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">
                  Payment Method *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => {
                    const next = e.target.value as PaymentMethod;
                    setPaymentMethod(next);
                    const cfg = getPaymentMethodConfig(next);
                    if (cfg.isPrepaid) {
                      setCodValue("0");
                    } else {
                      setCodValue("");
                    }
                  }}
                  className="erp-input"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold">COD Value (LKR)</label>
                  <button
                    type="button"
                    onClick={() => setCodValue("")}
                    className="text-[11px] font-semibold text-sage hover:underline"
                  >
                    Auto: {formatLKR(computed.suggestedCod)}
                  </button>
                </div>
                <input
                  type="number"
                  min="0"
                  placeholder={String(computed.suggestedCod)}
                  value={
                    codValue !== "" ? codValue : String(computed.suggestedCod)
                  }
                  onChange={(e) => setCodValue(e.target.value)}
                  className="erp-input font-mono font-semibold"
                />
              </div>
            </div>

            {!isEdit && (
              <label className="flex items-center gap-2.5 pt-2 text-xs font-medium text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={pushToCurfox}
                  onChange={(e) => setPushToCurfox(e.target.checked)}
                  className="rounded border-sand text-sage focus:ring-sage"
                />
                <Truck className="w-4 h-4 text-sage" />
                <span>
                  Push order to Royal Express (Curfox) immediately after saving
                </span>
              </label>
            )}
          </div>

          {/* Line Items */}
          <div className="erp-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Bedsheet Line Items ({items.length})
                </h2>
                <p className="text-xs text-muted">
                  Selling price &amp; unit profit auto-calculated from Profit Settings
                </p>
              </div>
              <button
                type="button"
                onClick={addItem}
                className="erp-btn-secondary text-xs px-3 py-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Add Product
              </button>
            </div>

            <div className="space-y-3">
              {items.map((item, idx) => {
                const calc = computed.lineDetails[idx];
                const sizeLabels =
                  item.fabricTier === "FULL_COTTON"
                    ? FULL_COTTON_SIZE_LABELS
                    : TWILL_SIZE_LABELS;
                return (
                  <div
                    key={idx}
                    className="p-4 rounded-xl bg-oat border border-sand space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-4">
                        <label className="font-semibold block mb-1">
                          Collection / Fabric
                        </label>
                        <select
                          value={item.fabricTier}
                          onChange={(e) =>
                            updateItem(idx, {
                              fabricTier: e.target.value as FabricTier,
                            })
                          }
                          className="erp-input"
                        >
                          <option value="TWILL">Twill Cotton (TC-)</option>
                          <option value="FULL_COTTON">
                            100% Full Cotton (FC-)
                          </option>
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="font-semibold block mb-1">Type</label>
                        <select
                          value={item.bedsheetType}
                          onChange={(e) =>
                            updateItem(idx, {
                              bedsheetType: e.target.value as BedsheetType,
                            })
                          }
                          className="erp-input"
                        >
                          <option value="FLAT">FLAT Set</option>
                          <option value="FITTED">FITTED Set</option>
                        </select>
                      </div>
                      <div className="sm:col-span-5">
                        <label className="font-semibold block mb-1">Bed Size</label>
                        <select
                          value={item.bedSize}
                          onChange={(e) =>
                            updateItem(idx, { bedSize: e.target.value as BedSize })
                          }
                          className="erp-input"
                        >
                          <option value="SINGLE">{sizeLabels.SINGLE}</option>
                          <option value="DOUBLE">{sizeLabels.DOUBLE}</option>
                          <option value="QUEEN">{sizeLabels.QUEEN}</option>
                          <option value="KING">{sizeLabels.KING}</option>
                          <option value="SUPER_KING">
                            {sizeLabels.SUPER_KING}
                          </option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6 relative">
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-semibold">
                            Bedding Design *
                          </label>
                          <Link
                            href="/designs"
                            className="text-[10px] font-semibold text-sage hover:underline"
                          >
                            + Collections
                          </Link>
                        </div>
                        {(() => {
                          const formatDesignValue = (d: CatalogDesign) =>
                            formatDesignLabel(d);
                          const currentVal = item.beddingDesign
                            .trim()
                            .toLowerCase();
                          const matchedDesign = currentVal
                            ? catalogDesigns.find((d) => {
                                const codeRaw = d.designCode
                                  .trim()
                                  .toLowerCase();
                                const codeBadge = formatDesignCodeBadge(
                                  d.designCode
                                ).toLowerCase();
                                return (
                                  formatDesignValue(d).toLowerCase() ===
                                    currentVal ||
                                  codeRaw === currentVal ||
                                  codeBadge === currentVal
                                );
                              })
                            : undefined;

                          const suggestions = catalogDesigns
                            .filter((d) => {
                              if (!currentVal) return true;
                              return (
                                d.designCode
                                  .toLowerCase()
                                  .includes(currentVal) ||
                                (d.name || "")
                                  .toLowerCase()
                                  .includes(currentVal) ||
                                d.collectionName
                                  .toLowerCase()
                                  .includes(currentVal) ||
                                formatDesignValue(d)
                                  .toLowerCase()
                                  .includes(currentVal)
                              );
                            })
                            .slice(0, 8);

                          return (
                            <>
                              <div className="flex items-center gap-2">
                                {matchedDesign && (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={matchedDesign.imageUrl}
                                    alt={matchedDesign.designCode}
                                    className="w-8 h-8 rounded-lg object-cover border border-sand shrink-0"
                                  />
                                )}
                                <input
                                  required
                                  placeholder="Code or name (e.g. TC-1070 or FC-01)"
                                  value={item.beddingDesign}
                                  onFocus={() => setActiveDesignRow(idx)}
                                  onBlur={() =>
                                    setTimeout(() => {
                                      setActiveDesignRow((cur) =>
                                        cur === idx ? null : cur
                                      );
                                    }, 180)
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const detected =
                                      detectFabricTierFromText(val);
                                    updateItem(
                                      idx,
                                      detected
                                        ? {
                                            beddingDesign: val,
                                            fabricTier: detected,
                                          }
                                        : { beddingDesign: val }
                                    );
                                    setActiveDesignRow(idx);
                                  }}
                                  className="erp-input"
                                />
                              </div>

                              {activeDesignRow === idx &&
                                suggestions.length > 0 && (
                                  <div className="absolute z-20 left-0 right-0 mt-1 bg-cream border border-sand rounded-xl shadow-soft max-h-56 overflow-y-auto divide-y divide-sand/50">
                                    {suggestions.map((d) => {
                                      const codeBadge = formatDesignCodeBadge(
                                        d.designCode
                                      );
                                      const designTier: FabricTier =
                                        d.collectionSlug === "fully-cotton" ||
                                        detectFabricTierFromText(
                                          `${d.designCode} ${d.collectionName}`
                                        ) === "FULL_COTTON"
                                          ? "FULL_COTTON"
                                          : "TWILL";
                                      return (
                                        <button
                                          type="button"
                                          key={d.id}
                                          onMouseDown={() => {
                                            updateItem(idx, {
                                              beddingDesign:
                                                formatDesignValue(d),
                                              fabricTier: designTier,
                                            });
                                            setActiveDesignRow(null);
                                          }}
                                          className="w-full text-left p-2 hover:bg-oat flex items-center gap-2.5 transition"
                                        >
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img
                                            src={d.imageUrl}
                                            alt={d.name || d.designCode}
                                            className="w-9 h-9 rounded-lg object-cover border border-sand shrink-0"
                                          />
                                          <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                              <span className="font-mono font-bold text-sage text-xs">
                                                {codeBadge}
                                              </span>
                                              {d.name && (
                                                <span className="font-semibold text-ink truncate text-xs">
                                                  {d.name}
                                                </span>
                                              )}
                                            </div>
                                            <div className="text-[10px] text-muted truncate">
                                              {d.collectionName}
                                            </div>
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                            </>
                          );
                        })()}
                      </div>
                      <div className="sm:col-span-3">
                        <label className="font-semibold block mb-1">Qty</label>
                        <input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={(e) =>
                            updateItem(idx, {
                              quantity: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="erp-input"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="font-semibold block mb-1">
                          Extra Pillows
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={item.pillowcaseQuantity}
                          onChange={(e) =>
                            updateItem(idx, {
                              pillowcaseQuantity: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            })
                          }
                          className="erp-input"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-sand/70">
                      <div className="text-muted">
                        <span className="font-semibold text-ink">
                          {item.fabricTier === "FULL_COTTON"
                            ? "100% Full Cotton"
                            : "Twill Cotton"}
                        </span>{" "}
                        • Unit: {formatLKR(calc.unitSell)} (Profit{" "}
                        {formatLKR(calc.unitProf)}) • Line Selling:{" "}
                        <span className="font-bold text-ink">
                          {formatLKR(calc.lineSelling)}
                        </span>{" "}
                        • Line Profit:{" "}
                        <span className="font-bold text-emerald-700">
                          {formatLKR(calc.lineProfit)}
                        </span>
                      </div>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="text-terracotta hover:underline inline-flex items-center gap-1 font-medium"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Live Profit Summary */}
        <div className="lg:col-span-4">
          <div className="erp-card p-6 sticky top-6 space-y-4">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-sage" />
              <h2 className="text-base font-bold text-ink">Live Profit Summary</h2>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Total Selling Price</span>
                <span className="font-mono font-bold text-ink">
                  {formatLKR(computed.totalSelling)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Order Total (Incl. Delivery)</span>
                <span className="font-mono font-semibold text-ink">
                  {formatLKR(computed.orderTotalAmount)}
                </span>
              </div>
              {computed.adv > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted">Advance Payment Paid</span>
                  <span className="font-mono font-semibold text-sage">
                    -{formatLKR(computed.adv)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pb-2 border-b border-sand/60">
                <span className="text-muted font-medium">
                  Remaining COD to Collect
                </span>
                <span className="font-mono font-bold text-ink">
                  {formatLKR(
                    codValue !== ""
                      ? Math.max(0, Number(codValue) || 0)
                      : computed.suggestedCod
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Gross Profit</span>
                <span className="font-mono font-bold text-ink">
                  {formatLKR(computed.grossProfit)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Discount</span>
                <span className="font-mono text-terracotta">
                  -{formatLKR(Number(discount) || 0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">
                  Delivery Excess (&gt; LKR {DELIVERY_FREE_LIMIT})
                </span>
                <span className="font-mono text-terracotta">
                  -{formatLKR(computed.delivDeduction)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">
                  {computed.paymentCfg.shortLabel} Fee (
                  {computed.paymentCfg.feePercentLabel} of{" "}
                  {formatLKR(computed.orderTotalAmount)})
                </span>
                <span className="font-mono text-terracotta">
                  -{formatLKR(computed.paymentGatewayFee)}
                </span>
              </div>
              <div className="pt-3 border-t border-sand flex justify-between items-center">
                <span className="text-sm font-bold text-ink">Net Profit</span>
                <span className="text-xl font-mono font-bold text-emerald-700">
                  {formatLKR(computed.netProfit)}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-muted pt-2 border-t border-sand/60">
              Formula: Net Profit = Gross Profit − Discount − max(0, Delivery − 400) − Payment Gateway Fee
            </p>
          </div>
        </div>
      </div>
    </form>
  );
}
