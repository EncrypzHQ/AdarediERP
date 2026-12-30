import { NextRequest, NextResponse } from "next/server";
import { buildDashboardView } from "@/server/db";

export async function GET(req: NextRequest) {
  try {
    const daysParam = req.nextUrl.searchParams.get("days");
    const periodDays = daysParam !== null ? Number(daysParam) : 30;
    const safeDays = Number.isFinite(periodDays) && periodDays >= 0 ? periodDays : 30;
    const view = await buildDashboardView(safeDays);
    return NextResponse.json(view);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load dashboard" },
      { status: 500 }
    );
  }
}
