import { NextRequest, NextResponse } from "next/server";
import { getPaymentMethodConfig } from "@/lib/payment";
import { mutateStore, readStore } from "@/server/db";
import {
  buildPricingMaps,
  calculateOrderTotals,
  inferFabricTierFromDesign,
} from "@/server/pricing";
import { generateManualOrderNumber } from "@/server/order-number";
import { orderRequestSchema } from "@/server/validation";
import type { BedSize, BedsheetType, OrderItem, OrderStatus } from "@/server/types";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const numId = Number(id);
    const store = await readStore();
    const order = store.orders.find((o) => o.id === numId);
    if (!order) {
      return NextResponse.json({ error: `Order not found: ${id}` }, { status: 404 });
    }
    return NextResponse.json(order);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load order" },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const numId = Number(id);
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
    const orderNo =
      d.orderNo !== undefined ? d.orderNo?.trim() || null : undefined;

    const updated = await mutateStore((store) => {
      const ord = store.orders.find((o) => o.id === numId);
      if (!ord) throw new Error(`NOT_FOUND:Order not found: ${id}`);

      if (
        waybillNo.length > 0 &&
        ord.waybillNo.toLowerCase() !== waybillNo.toLowerCase() &&
        store.orders.some(
          (o) =>
            o.waybillNo &&
            o.waybillNo.toLowerCase() === waybillNo.toLowerCase()
        )
      ) {
        throw new Error(`DUPLICATE:Waybill already exists: ${waybillNo}`);
      }

      const pricing = buildPricingMaps(store.pricingRules);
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

        return {
          id: store.nextItemId++,
          orderId: ord.id,
          bedsheetType: type,
          bedSize: size,
          beddingDesign: it.beddingDesign.trim(),
          quantity: qty,
          pillowcaseQuantity: pcQty,
          unitSellingPrice: unitSelling,
          unitProfit,
          lineSellingPrice:
            unitSelling * qty + pricing.pillowcaseSellingPrice * pcQty,
          lineProfit: unitProfit * qty + pricing.pillowcaseUnitProfit * pcQty,
        };
      });

      const paymentMethod = d.paymentMethod ?? ord.paymentMethod ?? "cod";
      const orderStatus = d.orderStatus ?? ord.orderStatus ?? "ACTIVE";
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
      if (orderNo !== undefined) {
        ord.orderNo =
          orderNo ||
          generateManualOrderNumber(
            store.orders.filter((o) => o.id !== ord.id).map((o) => o.orderNo),
            ord.createdAt
          );
      } else if (!ord.orderNo) {
        ord.orderNo = generateManualOrderNumber(
          store.orders.filter((o) => o.id !== ord.id).map((o) => o.orderNo),
          ord.createdAt
        );
      }
      ord.waybillNo = waybillNo;
      ord.customerName = d.customerName.trim();
      ord.primaryPhone = d.primaryPhone.trim();
      ord.secondaryPhone = d.secondaryPhone?.trim() || null;
      ord.address = d.address.trim();
      ord.nearestCity = d.nearestCity.trim();
      ord.district = d.district.trim();
      ord.weight = d.weight ?? null;
      if (d.createdAt && !Number.isNaN(new Date(d.createdAt).getTime())) {
        ord.createdAt = new Date(d.createdAt).toISOString();
      }
      ord.deliveryCharge = d.deliveryCharge;
      ord.advancePayment = advancePayment;
      ord.codValue = resolvedCod;
      ord.discount = d.discount;
      ord.paymentMethod = paymentMethod;
      ord.paymentGatewayFee = totals.paymentGatewayFee;
      ord.orderStatus = orderStatus;
      ord.items = items;
      ord.totalSellingPrice = totals.totalSellingPrice;
      ord.grossProfit = totals.grossProfit;
      ord.netProfit = totals.netProfit;
      // Reset Curfox state on edit (matching OrderService.java)
      ord.curfoxSyncStatus = "NOT_SYNCED";
      ord.curfoxSyncedAt = null;
      ord.curfoxSyncMessage = null;
      ord.curfoxLastStatus = null;

      store.orders.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
          b.id - a.id
      );

      return ord;
    });

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("NOT_FOUND:")) {
      return NextResponse.json(
        { error: err.message.replace("NOT_FOUND:", "") },
        { status: 404 }
      );
    }
    if (err instanceof Error && err.message.startsWith("DUPLICATE:")) {
      return NextResponse.json(
        { error: err.message.replace("DUPLICATE:", "") },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update order" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const numId = Number(id);
    const body = (await req.json()) as {
      waybillNo?: string;
      orderNo?: string | null;
      orderStatus?: OrderStatus;
      payoutCompleted?: boolean;
      shipped?: boolean;
    };
    const nextWaybill =
      body.waybillNo !== undefined ? String(body.waybillNo).trim() : undefined;
    const nextOrderNo =
      body.orderNo !== undefined
        ? body.orderNo
          ? String(body.orderNo).trim()
          : null
        : undefined;
    const nextOrderStatus: OrderStatus | undefined =
      body.orderStatus &&
      ["ACTIVE", "RETURNED", "CANCELLED", "FAILED"].includes(body.orderStatus)
        ? body.orderStatus
        : undefined;

    const updated = await mutateStore((store) => {
      const ord = store.orders.find((o) => o.id === numId);
      if (!ord) throw new Error(`NOT_FOUND:Order not found: ${id}`);

      if (
        nextWaybill !== undefined &&
        nextWaybill.length > 0 &&
        ord.waybillNo.toLowerCase() !== nextWaybill.toLowerCase() &&
        store.orders.some(
          (o) =>
            o.waybillNo &&
            o.waybillNo.toLowerCase() === nextWaybill.toLowerCase()
        )
      ) {
        throw new Error(`DUPLICATE:Waybill already exists: ${nextWaybill}`);
      }

      if (nextWaybill !== undefined && ord.waybillNo !== nextWaybill) {
        ord.waybillNo = nextWaybill;
        if (ord.curfoxSyncStatus === "SYNCED") {
          ord.curfoxSyncStatus = "NOT_SYNCED";
          ord.curfoxSyncedAt = null;
        }
      }
      if (nextOrderNo !== undefined) {
        ord.orderNo = nextOrderNo;
      }
      if (nextOrderStatus !== undefined) {
        ord.orderStatus = nextOrderStatus;
        if (nextOrderStatus !== "ACTIVE") {
          ord.payoutCompleted = false;
        }
        const totals = calculateOrderTotals(
          ord.items,
          ord.discount,
          ord.deliveryCharge,
          ord.paymentMethod,
          nextOrderStatus
        );
        ord.grossProfit = totals.grossProfit;
        ord.paymentGatewayFee = totals.paymentGatewayFee;
        ord.netProfit = totals.netProfit;
      }
      if (typeof body.payoutCompleted === "boolean") {
        ord.payoutCompleted = body.payoutCompleted;
      }
      if (typeof body.shipped === "boolean") {
        ord.shipped = body.shipped;
        ord.shippedAt = body.shipped ? new Date().toISOString() : null;
      }
      return ord;
    });

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("NOT_FOUND:")) {
      return NextResponse.json(
        { error: err.message.replace("NOT_FOUND:", "") },
        { status: 404 }
      );
    }
    if (err instanceof Error && err.message.startsWith("DUPLICATE:")) {
      return NextResponse.json(
        { error: err.message.replace("DUPLICATE:", "") },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update waybill" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const numId = Number(id);
    await mutateStore((store) => {
      const idx = store.orders.findIndex((o) => o.id === numId);
      if (idx === -1) throw new Error(`NOT_FOUND:Order not found: ${id}`);
      store.orders.splice(idx, 1);
    });
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("NOT_FOUND:")) {
      return NextResponse.json(
        { error: err.message.replace("NOT_FOUND:", "") },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete order" },
      { status: 500 }
    );
  }
}
