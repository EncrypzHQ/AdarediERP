import { NextRequest, NextResponse } from "next/server";
import { fetchOrderTracking } from "@/server/curfox";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const events = await fetchOrderTracking(Number(id));
    return NextResponse.json(events);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch tracking" },
      { status: 400 }
    );
  }
}
