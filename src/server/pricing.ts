import {
  calculatePaymentGatewayFee,
  type PaymentMethod,
} from "@/lib/payment";
import type {
  BedSize,
  BedsheetType,
  OrderItem,
  OrderStatus,
  PricingRule,
} from "@/server/types";

export const KEY_PILLOWCASE = "PILLOWCASE";
export const DELIVERY_CHARGE_FREE_LIMIT = 400;

export const BEDSHEET_TYPES: BedsheetType[] = ["FLAT", "FITTED"];
export const BED_SIZES: BedSize[] = [
  "SINGLE",
  "DOUBLE",
  "QUEEN",
  "KING",
  "SUPER_KING",
];

export function createDefaultPricingRules(): PricingRule[] {
  const now = new Date().toISOString();
  return [
    {
      id: 1,
      itemKey: "FLAT_SINGLE",
      bedsheetType: "FLAT",
      bedSize: "SINGLE",
      itemLabel: 'Flat Sheet — Single (60" × 90")',
      sellingPrice: 1400,
      unitProfit: 750,
      updatedAt: now,
    },
    {
      id: 2,
      itemKey: "FLAT_DOUBLE",
      bedsheetType: "FLAT",
      bedSize: "DOUBLE",
      itemLabel: 'Flat Sheet — Double (72" × 90")',
      sellingPrice: 1600,
      unitProfit: 900,
      updatedAt: now,
    },
    {
      id: 3,
      itemKey: "FLAT_QUEEN",
      bedsheetType: "FLAT",
      bedSize: "QUEEN",
      itemLabel: 'Flat Sheet — Queen (80" × 90")',
      sellingPrice: 1750,
      unitProfit: 920,
      updatedAt: now,
    },
    {
      id: 4,
      itemKey: "FLAT_KING",
      bedsheetType: "FLAT",
      bedSize: "KING",
      itemLabel: 'Flat Sheet — King (90" × 100")',
      sellingPrice: 1900,
      unitProfit: 1020,
      updatedAt: now,
    },
    {
      id: 5,
      itemKey: "FLAT_SUPER_KING",
      bedsheetType: "FLAT",
      bedSize: "SUPER_KING",
      itemLabel: 'Flat Sheet — Super King (108" × 108")',
      sellingPrice: 2050,
      unitProfit: 1100,
      updatedAt: now,
    },
    {
      id: 6,
      itemKey: "FITTED_SINGLE",
      bedsheetType: "FITTED",
      bedSize: "SINGLE",
      itemLabel: 'Fitted Sheet — Single (36" × 78")',
      sellingPrice: 1800,
      unitProfit: 1150,
      updatedAt: now,
    },
    {
      id: 7,
      itemKey: "FITTED_DOUBLE",
      bedsheetType: "FITTED",
      bedSize: "DOUBLE",
      itemLabel: 'Fitted Sheet — Double (48" × 78")',
      sellingPrice: 2000,
      unitProfit: 1300,
      updatedAt: now,
    },
    {
      id: 8,
      itemKey: "FITTED_QUEEN",
      bedsheetType: "FITTED",
      bedSize: "QUEEN",
      itemLabel: 'Fitted Sheet — Queen (60" × 78")',
      sellingPrice: 2150,
      unitProfit: 1320,
      updatedAt: now,
    },
    {
      id: 9,
      itemKey: "FITTED_KING",
      bedsheetType: "FITTED",
      bedSize: "KING",
      itemLabel: 'Fitted Sheet — King (72" × 78")',
      sellingPrice: 2300,
      unitProfit: 1420,
      updatedAt: now,
    },
    {
      id: 10,
      itemKey: "FITTED_SUPER_KING",
      bedsheetType: "FITTED",
      bedSize: "SUPER_KING",
      itemLabel: 'Fitted Sheet — Super King (78" × 84")',
      sellingPrice: 2450,
      unitProfit: 1500,
      updatedAt: now,
    },
    {
      id: 11,
      itemKey: KEY_PILLOWCASE,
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
  let pillowcaseSellingPrice = 220;
  let pillowcaseUnitProfit = 125;

  for (const r of rules) {
    if (r.itemKey === KEY_PILLOWCASE) {
      pillowcaseSellingPrice = r.sellingPrice;
      pillowcaseUnitProfit = r.unitProfit;
    } else if (r.bedsheetType && r.bedSize) {
      sellingPrices[r.bedsheetType][r.bedSize] = r.sellingPrice;
      unitProfits[r.bedsheetType][r.bedSize] = r.unitProfit;
    }
  }

  return {
    sellingPrices,
    unitProfits,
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

  // Returned, Cancelled, or Failed order: no product revenue/profit; we lose the courier charge from profit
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
