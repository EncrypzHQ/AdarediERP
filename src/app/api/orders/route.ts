import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mutateStore, readStore } from "@/server/db";
import { buildPricingMaps, calculateOrderTotals } from "@/server/pricing";
import { getCurfoxConfig, syncOrderToCurfox } from "@/server/curfox";
import type { BedSize, BedsheetType, CustomerOrder, OrderItem } from "@/server/types";

const orderItemSchema = z.object({
  bedsheetType: z.enum(["FLAT", "FITTED"]),
  bedSize: z.enum(["SINGLE", "DOUBLE", "QUEEN", "KING", "SUPER_KING"]),
  beddingDesign: z.string().min(1, "Bedding design is required"),
  quantity: z.coerce.number().int().min(1).default(1),
  pillowcaseQuantity: z.coerce.number().int().min(0).default(0),
  unitSellingPrice: z.coerce.number().min(0).optional(),
  unitProfit: z.coerce.number().min(0).optional(),
});

export const orderRequestSchema = z.object({
  waybillNo: z.string().min(1, "Waybill number is required"),
  customerName: z.string().min(1, "Customer name is required"),
  primaryPhone: z.string().min(5, "Primary phone is required"),
  secondaryPhone: z.string().optional().nullable(),
  address: z.string().min(1, "Address is required"),
  nearestCity: z.string().min(1, "Nearest city is required"),
  district: z.string().min(1, "District is required"),
  weight: z.coerce.number().min(0).optional().nullable(),
  createdAt: z.string().optional().nullable(),
  deliveryCharge: z.coerce.number().min(0).default(0),
  codValue: z.coerce.number().min(0).default(0),
  discount: z.coerce.number().min(0).default(0),
  pushToCurfox: z.boolean().optional().default(false),
  items: z.array(orderItemSchema).min(1, "At least one bedsheet item is required"),
});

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
    const waybillNo = d.waybillNo.trim();

    let saved: CustomerOrder;
    try {
      saved = await mutateStore((store) => {
        if (
          store.orders.some(
            (o) => o.waybillNo.toLowerCase() === waybillNo.toLowerCase()
          )
        ) {
          throw new Error(`DUPLICATE_WAYBILL:Waybill already exists: ${waybillNo}`);
        }

        const pricing = buildPricingMaps(store.pricingRules);
        const orderId = store.nextOrderId++;

        const items: OrderItem[] = d.items.map((it) => {
          const type = it.bedsheetType as BedsheetType;
          const size = it.bedSize as BedSize;
          const unitSelling =
            it.unitSellingPrice ?? pricing.sellingPrices[type][size];
          const unitProfit = it.unitProfit ?? pricing.unitProfits[type][size];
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

        const totals = calculateOrderTotals(items, d.discount, d.deliveryCharge);
        const createdAt =
          d.createdAt && !Number.isNaN(new Date(d.createdAt).getTime())
            ? new Date(d.createdAt).toISOString()
            : new Date().toISOString();

        const order: CustomerOrder = {
          id: orderId,
          createdAt,
          waybillNo,
          customerName: d.customerName.trim(),
          primaryPhone: d.primaryPhone.trim(),
          secondaryPhone: d.secondaryPhone?.trim() || null,
          address: d.address.trim(),
          nearestCity: d.nearestCity.trim(),
          district: d.district.trim(),
          weight: d.weight ?? null,
          deliveryCharge: d.deliveryCharge,
          codValue: d.codValue,
          discount: d.discount,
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
    if (d.pushToCurfox && curfoxCfg.autoSyncOnCreate && curfoxCfg.configured) {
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
