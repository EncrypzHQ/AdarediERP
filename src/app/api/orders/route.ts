import { NextRequest, NextResponse } from "next/server";
import { getPaymentMethodConfig } from "@/lib/payment";
import { mutateStore, readStore } from "@/server/db";
import {
  buildPricingMaps,
  calculateOrderTotals,
  inferFabricTierFromDesign,
} from "@/server/pricing";
import { getCurfoxConfig, syncOrderToCurfox } from "@/server/curfox";
import { generateManualOrderNumber } from "@/server/order-number";
import { orderRequestSchema } from "@/server/validation";
import type { BedSize, BedsheetType, CustomerOrder, OrderItem } from "@/server/types";

export async function GET() {
  try {
    const store = await readStore();
    return NextResponse.json(store.orders);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list orders" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = orderRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid order payload" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const waybillNo = (d.waybillNo || "").trim();
    const orderNo = d.orderNo?.trim() || null;

    let saved: CustomerOrder;
    try {
      saved = await mutateStore((store) => {
        if (
          waybillNo.length > 0 &&
          store.orders.some(
            (o) =>
              o.waybillNo &&
              o.waybillNo.toLowerCase() === waybillNo.toLowerCase()
          )
        ) {
          throw new Error(`DUPLICATE_WAYBILL:Waybill already exists: ${waybillNo}`);
        }

        const pricing = buildPricingMaps(store.pricingRules);
        const orderId = store.nextOrderId++;

        const items: OrderItem[] = d.items.map((it) => {
          const type = it.bedsheetType as BedsheetType;
          const size = it.bedSize as BedSize;
          const tier = inferFabricTierFromDesign(
            it.beddingDesign,
            it.fabricTier
          );
          const sellMap =
            tier === "FULL_COTTON"
              ? pricing.fullCottonSellingPrices
              : pricing.sellingPrices;
          const profMap =
            tier === "FULL_COTTON"
              ? pricing.fullCottonUnitProfits
              : pricing.unitProfits;
          const unitSelling = it.unitSellingPrice ?? sellMap[type][size];
          const unitProfit = it.unitProfit ?? profMap[type][size];
          const qty = Math.max(1, it.quantity);
          const pcQty = Math.max(0, it.pillowcaseQuantity);

          const lineSellingPrice =
            unitSelling * qty + pricing.pillowcaseSellingPrice * pcQty;
          const lineProfit =
            unitProfit * qty + pricing.pillowcaseUnitProfit * pcQty;

          return {
            id: store.nextItemId++,
            orderId,
            bedsheetType: type,
            bedSize: size,
            beddingDesign: it.beddingDesign.trim(),
            quantity: qty,
            pillowcaseQuantity: pcQty,
            unitSellingPrice: unitSelling,
            unitProfit,
            lineSellingPrice,
            lineProfit,
          };
        });

        const paymentMethod = d.paymentMethod ?? "cod";
        const orderStatus = d.orderStatus ?? "ACTIVE";
        const totals = calculateOrderTotals(
          items,
          d.discount,
          d.deliveryCharge,
          paymentMethod,
          orderStatus
        );
        const advancePayment = Math.max(0, d.advancePayment ?? 0);
        const orderTotal = Math.max(
          0,
          totals.totalSellingPrice - d.discount + d.deliveryCharge
        );
        const paymentCfg = getPaymentMethodConfig(paymentMethod);
        const defaultCod = paymentCfg.isPrepaid
          ? 0
          : Math.max(0, Math.round((orderTotal - advancePayment) * 100) / 100);
        const resolvedCod =
          d.codValue !== undefined ? Math.max(0, d.codValue) : defaultCod;

        const createdAt =
          d.createdAt && !Number.isNaN(new Date(d.createdAt).getTime())
            ? new Date(d.createdAt).toISOString()
            : new Date().toISOString();

        const resolvedOrderNo =
          orderNo ||
          generateManualOrderNumber(
            store.orders.map((o) => o.orderNo),
            createdAt
          );

        const order: CustomerOrder = {
          id: orderId,
          orderNo: resolvedOrderNo,
          createdAt,
          waybillNo,
          customerName: d.customerName.trim(),
          primaryPhone: d.primaryPhone.trim(),
          secondaryPhone: d.secondaryPhone?.trim() || null,
          address: d.address.trim(),
          nearestCity: d.nearestCity.trim(),
          district: d.district.trim(),
          weight: d.weight ?? 1,
          deliveryCharge: d.deliveryCharge,
          advancePayment,
          codValue: resolvedCod,
          discount: d.discount,
          paymentMethod,
          paymentGatewayFee: totals.paymentGatewayFee,
          orderStatus,
          payoutCompleted:
            paymentMethod === "bank_transfer" ||
            paymentMethod === "payhere" ||
            paymentMethod === "payable" ||
            (paymentMethod === "cod" && resolvedCod === 0 && advancePayment > 0),
          shipped: false,
          shippedAt: null,
          totalSellingPrice: totals.totalSellingPrice,
          grossProfit: totals.grossProfit,
          netProfit: totals.netProfit,
          curfoxSyncStatus: "NOT_SYNCED",
          curfoxSyncMessage: null,
          curfoxSyncedAt: null,
          curfoxLastStatus: null,
          items,
        };

        store.orders.unshift(order);
        store.orders.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
            b.id - a.id
        );
        return order;
      });
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("DUPLICATE_WAYBILL:")) {
        return NextResponse.json(
          { error: err.message.replace("DUPLICATE_WAYBILL:", "") },
          { status: 409 }
        );
      }
      throw err;
    }

    const curfoxCfg = getCurfoxConfig();
    if (
      d.pushToCurfox &&
      waybillNo.length > 0 &&
      curfoxCfg.autoSyncOnCreate &&
      curfoxCfg.configured
    ) {
      saved = await syncOrderToCurfox(saved.id);
    }

    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create order" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const deletedCount = await mutateStore((store) => {
      const count = store.orders.length;
      store.orders = [];
      return count;
    });
    return NextResponse.json({
      message: "All orders have been deleted successfully",
      deletedCount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete orders" },
      { status: 500 }
    );
  }
}
