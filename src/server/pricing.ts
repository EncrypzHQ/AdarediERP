import {
  calculatePaymentGatewayFee,
  type PaymentMethod,
} from "@/lib/payment";
import type {
  BedSize,
  BedsheetType,
  FabricTier,
  OrderItem,
  OrderStatus,
  PricingRule,
} from "@/server/types";

export const KEY_PILLOWCASE = "PILLOWCASE";
export const PREFIX_FULL_COTTON_KEY = "FC_";
export const DELIVERY_CHARGE_FREE_LIMIT = 400;

export const BEDSHEET_TYPES: BedsheetType[] = ["FLAT", "FITTED"];
export const BED_SIZES: BedSize[] = [
  "SINGLE",
  "DOUBLE",
  "QUEEN",
  "KING",
  "SUPER_KING",
];

export function isFullCottonRuleKey(itemKey: string): boolean {
  return itemKey.trim().toUpperCase().startsWith(PREFIX_FULL_COTTON_KEY);
}

export function inferFabricTierFromDesign(
  beddingDesign?: string | null,
  explicitTier?: FabricTier | null
): FabricTier {
  if (explicitTier === "FULL_COTTON" || explicitTier === "TWILL") {
    return explicitTier;
  }
  const text = (beddingDesign || "").trim();
  if (!text) return "TWILL";
  if (/\bfc\s*-\s*[a-z0-9]+/i.test(text) || /\bfull(?:y)?\s+cotton\b/i.test(text) || /\b100%\s*cotton\b/i.test(text)) {
    return "FULL_COTTON";
  }
  return "TWILL";
}

export function createDefaultPricingRules(): PricingRule[] {
  const now = new Date().toISOString();
  return [
    // Twill Cotton Collection (TC-)
    {
      id: 1,
      itemKey: "FLAT_SINGLE",
      fabricTier: "TWILL",
      bedsheetType: "FLAT",
      bedSize: "SINGLE",
      itemLabel: 'Twill Flat Sheet - Single (60" x 90")',
      sellingPrice: 1400,
      unitProfit: 750,
      updatedAt: now,
    },
    {
      id: 2,
      itemKey: "FLAT_DOUBLE",
      fabricTier: "TWILL",
      bedsheetType: "FLAT",
      bedSize: "DOUBLE",
      itemLabel: 'Twill Flat Sheet - Double (72" x 90")',
      sellingPrice: 1600,
      unitProfit: 900,
      updatedAt: now,
    },
    {
      id: 3,
      itemKey: "FLAT_QUEEN",
      fabricTier: "TWILL",
      bedsheetType: "FLAT",
      bedSize: "QUEEN",
      itemLabel: 'Twill Flat Sheet - Queen (80" x 90")',
      sellingPrice: 1750,
      unitProfit: 920,
      updatedAt: now,
    },
    {
      id: 4,
      itemKey: "FLAT_KING",
      fabricTier: "TWILL",
      bedsheetType: "FLAT",
      bedSize: "KING",
      itemLabel: 'Twill Flat Sheet - King (90" x 100")',
      sellingPrice: 1900,
      unitProfit: 1020,
      updatedAt: now,
    },
    {
      id: 5,
      itemKey: "FLAT_SUPER_KING",
      fabricTier: "TWILL",
      bedsheetType: "FLAT",
      bedSize: "SUPER_KING",
      itemLabel: 'Twill Flat Sheet - Super King (108" x 108")',
      sellingPrice: 2050,
      unitProfit: 1100,
      updatedAt: now,
    },
    {
      id: 6,
      itemKey: "FITTED_SINGLE",
      fabricTier: "TWILL",
      bedsheetType: "FITTED",
      bedSize: "SINGLE",
      itemLabel: 'Twill Fitted Sheet - Single (36" x 78")',
      sellingPrice: 1800,
      unitProfit: 1150,
      updatedAt: now,
    },
    {
      id: 7,
      itemKey: "FITTED_DOUBLE",
      fabricTier: "TWILL",
      bedsheetType: "FITTED",
      bedSize: "DOUBLE",
      itemLabel: 'Twill Fitted Sheet - Double (48" x 78")',
      sellingPrice: 2000,
      unitProfit: 1300,
      updatedAt: now,
    },
    {
      id: 8,
      itemKey: "FITTED_QUEEN",
      fabricTier: "TWILL",
      bedsheetType: "FITTED",
      bedSize: "QUEEN",
      itemLabel: 'Twill Fitted Sheet - Queen (60" x 78")',
      sellingPrice: 2150,
      unitProfit: 1320,
      updatedAt: now,
    },
    {
      id: 9,
      itemKey: "FITTED_KING",
      fabricTier: "TWILL",
      bedsheetType: "FITTED",
      bedSize: "KING",
      itemLabel: 'Twill Fitted Sheet - King (72" x 78")',
      sellingPrice: 2300,
      unitProfit: 1420,
      updatedAt: now,
    },
    {
      id: 10,
      itemKey: "FITTED_SUPER_KING",
      fabricTier: "TWILL",
      bedsheetType: "FITTED",
      bedSize: "SUPER_KING",
      itemLabel: 'Twill Fitted Sheet - Super King (78" x 84")',
      sellingPrice: 2450,
      unitProfit: 1500,
      updatedAt: now,
    },

    // 100% Fully Cotton Collection (FC- | 100" Extra-Length)
    {
      id: 12,
      itemKey: "FC_FLAT_SINGLE",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FLAT",
      bedSize: "SINGLE",
      itemLabel: '100% Cotton Flat Set - Single (6x3 ft, 100" x 60")',
      sellingPrice: 1900,
      unitProfit: 1000,
      updatedAt: now,
    },
    {
      id: 13,
      itemKey: "FC_FLAT_DOUBLE",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FLAT",
      bedSize: "DOUBLE",
      itemLabel: '100% Cotton Flat Set - Double (6x4 ft, 100" x 72")',
      sellingPrice: 2150,
      unitProfit: 1150,
      updatedAt: now,
    },
    {
      id: 14,
      itemKey: "FC_FLAT_QUEEN",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FLAT",
      bedSize: "QUEEN",
      itemLabel: '100% Cotton Flat Set - Queen (6x5 ft, 100" x 90")',
      sellingPrice: 2400,
      unitProfit: 1250,
      updatedAt: now,
    },
    {
      id: 15,
      itemKey: "FC_FLAT_KING",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FLAT",
      bedSize: "KING",
      itemLabel: '100% Cotton Flat Set - King (6x6 ft, 100" x 100")',
      sellingPrice: 2650,
      unitProfit: 1400,
      updatedAt: now,
    },
    {
      id: 16,
      itemKey: "FC_FLAT_SUPER_KING",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FLAT",
      bedSize: "SUPER_KING",
      itemLabel: '100% Cotton Flat Set - Super King (6x7 ft, 100" x 110")',
      sellingPrice: 2900,
      unitProfit: 1550,
      updatedAt: now,
    },
    {
      id: 17,
      itemKey: "FC_FITTED_SINGLE",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FITTED",
      bedSize: "SINGLE",
      itemLabel: '100% Cotton Fitted Set - Single (6x3 ft, 100" x 60")',
      sellingPrice: 2300,
      unitProfit: 1400,
      updatedAt: now,
    },
    {
      id: 18,
      itemKey: "FC_FITTED_DOUBLE",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FITTED",
      bedSize: "DOUBLE",
      itemLabel: '100% Cotton Fitted Set - Double (6x4 ft, 100" x 72")',
      sellingPrice: 2550,
      unitProfit: 1550,
      updatedAt: now,
    },
    {
      id: 19,
      itemKey: "FC_FITTED_QUEEN",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FITTED",
      bedSize: "QUEEN",
      itemLabel: '100% Cotton Fitted Set - Queen (6x5 ft, 100" x 90")',
      sellingPrice: 2800,
      unitProfit: 1650,
      updatedAt: now,
    },
    {
      id: 20,
      itemKey: "FC_FITTED_KING",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FITTED",
      bedSize: "KING",
      itemLabel: '100% Cotton Fitted Set - King (6x6 ft, 100" x 100")',
      sellingPrice: 3050,
      unitProfit: 1800,
      updatedAt: now,
    },
    {
      id: 21,
      itemKey: "FC_FITTED_SUPER_KING",
      fabricTier: "FULL_COTTON",
      bedsheetType: "FITTED",
      bedSize: "SUPER_KING",
      itemLabel: '100% Cotton Fitted Set - Super King (6x7 ft, 100" x 110")',
      sellingPrice: 3300,
      unitProfit: 1950,
      updatedAt: now,
    },

    // Extra Pillowcases
    {
      id: 11,
      itemKey: KEY_PILLOWCASE,
      fabricTier: null,
      bedsheetType: null,
      bedSize: null,
      itemLabel: "Extra Pillowcase (Standard)",
      sellingPrice: 220,
      unitProfit: 125,
      updatedAt: now,
    },
  ];
}

export function buildPricingMaps(rules: PricingRule[]) {
  const sellingPrices: Record<BedsheetType, Record<BedSize, number>> = {
    FLAT: { SINGLE: 1400, DOUBLE: 1600, QUEEN: 1750, KING: 1900, SUPER_KING: 2050 },
    FITTED: { SINGLE: 1800, DOUBLE: 2000, QUEEN: 2150, KING: 2300, SUPER_KING: 2450 },
  };
  const unitProfits: Record<BedsheetType, Record<BedSize, number>> = {
    FLAT: { SINGLE: 750, DOUBLE: 900, QUEEN: 920, KING: 1020, SUPER_KING: 1100 },
    FITTED: { SINGLE: 1150, DOUBLE: 1300, QUEEN: 1320, KING: 1420, SUPER_KING: 1500 },
  };
  const fullCottonSellingPrices: Record<BedsheetType, Record<BedSize, number>> = {
    FLAT: { SINGLE: 1900, DOUBLE: 2150, QUEEN: 2400, KING: 2650, SUPER_KING: 2900 },
    FITTED: { SINGLE: 2300, DOUBLE: 2550, QUEEN: 2800, KING: 3050, SUPER_KING: 3300 },
  };
  const fullCottonUnitProfits: Record<BedsheetType, Record<BedSize, number>> = {
    FLAT: { SINGLE: 1000, DOUBLE: 1150, QUEEN: 1250, KING: 1400, SUPER_KING: 1550 },
    FITTED: { SINGLE: 1400, DOUBLE: 1550, QUEEN: 1650, KING: 1800, SUPER_KING: 1950 },
  };
  let pillowcaseSellingPrice = 220;
  let pillowcaseUnitProfit = 125;

  for (const r of rules) {
    if (r.itemKey === KEY_PILLOWCASE) {
      pillowcaseSellingPrice = r.sellingPrice;
      pillowcaseUnitProfit = r.unitProfit;
    } else if (isFullCottonRuleKey(r.itemKey) && r.bedsheetType && r.bedSize) {
      fullCottonSellingPrices[r.bedsheetType][r.bedSize] = r.sellingPrice;
      fullCottonUnitProfits[r.bedsheetType][r.bedSize] = r.unitProfit;
    } else if (r.bedsheetType && r.bedSize) {
      sellingPrices[r.bedsheetType][r.bedSize] = r.sellingPrice;
      unitProfits[r.bedsheetType][r.bedSize] = r.unitProfit;
    }
  }

  return {
    sellingPrices,
    unitProfits,
    fullCottonSellingPrices,
    fullCottonUnitProfits,
    pillowcaseSellingPrice,
    pillowcaseUnitProfit,
  };
}

export function calculateOrderTotals(
  items: Pick<OrderItem, "lineSellingPrice" | "lineProfit">[],
  discount: number,
  deliveryCharge: number,
  paymentMethod: PaymentMethod = "cod",
  orderStatus: OrderStatus = "ACTIVE"
): {
  totalSellingPrice: number;
  grossProfit: number;
  paymentGatewayFee: number;
  netProfit: number;
} {
  const totalSellingPrice = items.reduce((s, it) => s + it.lineSellingPrice, 0);
  const grossProfit = items.reduce((s, it) => s + it.lineProfit, 0);
  const safeDiscount = Math.max(0, discount || 0);
  const safeDelivery = Math.max(0, deliveryCharge || 0);

  if (
    orderStatus === "RETURNED" ||
    orderStatus === "CANCELLED" ||
    orderStatus === "FAILED"
  ) {
    const courierLoss = paymentMethod === "cod" || safeDelivery > 0 ? safeDelivery : 0;
    return {
      totalSellingPrice: Math.round(totalSellingPrice * 100) / 100,
      grossProfit: 0,
      paymentGatewayFee: 0,
      netProfit: courierLoss > 0 ? -Math.round(courierLoss * 100) / 100 : 0,
    };
  }

  const deliveryDeduction = Math.max(0, safeDelivery - DELIVERY_CHARGE_FREE_LIMIT);
  const orderTotalAmount = Math.max(0, totalSellingPrice - safeDiscount + safeDelivery);
  const paymentGatewayFee = calculatePaymentGatewayFee(
    orderTotalAmount,
    paymentMethod
  );
  const netProfit = Math.max(
    0,
    grossProfit - safeDiscount - deliveryDeduction - paymentGatewayFee
  );

  return {
    totalSellingPrice: Math.round(totalSellingPrice * 100) / 100,
    grossProfit: Math.round(grossProfit * 100) / 100,
    paymentGatewayFee: Math.round(paymentGatewayFee * 100) / 100,
    netProfit: Math.round(netProfit * 100) / 100,
  };
}
