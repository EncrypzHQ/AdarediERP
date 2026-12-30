import { NextRequest, NextResponse } from "next/server";
import { mutateStore, readStore } from "@/server/db";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ waybillNo: string }> }
) {
  try {
    const { waybillNo } = await context.params;
    const store = await readStore();
    const order = store.orders.find(
      (o) => o.waybillNo.toLowerCase() === waybillNo.toLowerCase()
    );
    if (!order) {
      return NextResponse.json(
        { error: `Order not found for waybill: ${waybillNo}` },
        { status: 404 }
      );
    }
    return NextResponse.json(order);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to find order" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ waybillNo: string }> }
) {
  try {
    const { waybillNo } = await context.params;
    await mutateStore((store) => {
      const idx = store.orders.findIndex(
        (o) => o.waybillNo.toLowerCase() === waybillNo.toLowerCase()
      );
      if (idx === -1) {
        throw new Error(`NOT_FOUND:Order not found for waybill: ${waybillNo}`);
      }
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
