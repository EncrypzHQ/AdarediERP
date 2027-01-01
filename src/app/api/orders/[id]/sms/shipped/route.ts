import { NextRequest, NextResponse } from "next/server";
import { readStore } from "@/server/db";
import {
  buildOrderShippedSmsText,
  getTextLkConfig,
  normalizeTextLkRecipient,
  sendOrderShippedSms,
} from "@/server/textlk";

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
      return NextResponse.json(
        { error: `Order not found: ${id}` },
        { status: 404 }
      );
    }

    const cfg = getTextLkConfig();
    return NextResponse.json({
      configured: cfg.configured,
      senderId: cfg.senderId,
      sendOnShipped: cfg.sendOnShipped,
      recipient: normalizeTextLkRecipient(order.primaryPhone),
      rawPhone: order.primaryPhone,
      previewMessage: buildOrderShippedSmsText(order),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to build SMS preview",
      },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const numId = Number(id);
    let customMessage: string | undefined;
    try {
      const body = await req.json();
      if (typeof body?.message === "string" && body.message.trim()) {
        customMessage = body.message.trim();
      }
    } catch {
      // Optional body
    }

    const outcome = await sendOrderShippedSms(numId, { customMessage });
    return NextResponse.json(
      {
        ok: outcome.smsSent,
        smsSent: outcome.smsSent,
        smsError: outcome.smsError ?? null,
        order: outcome.order,
      },
      { status: outcome.smsSent ? 200 : 502 }
    );
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("NOT_FOUND:")) {
      return NextResponse.json(
        { error: err.message.replace("NOT_FOUND:", "") },
        { status: 404 }
      );
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to send Shipped SMS",
      },
      { status: 500 }
    );
  }
}
