import { NextRequest, NextResponse } from "next/server";
import { syncOrderToCurfox } from "@/server/curfox";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const updated = await syncOrderToCurfox(Number(id));
    return NextResponse.json(updated);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Curfox sync failed" },
      { status: 500 }
    );
  }
}
