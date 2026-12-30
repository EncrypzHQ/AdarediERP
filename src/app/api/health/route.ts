import { NextResponse } from "next/server";
import { getDatabaseMode, readStore } from "@/server/db";
import { getCurfoxConfig } from "@/server/curfox";

export async function GET() {
  try {
    const store = await readStore();
    const curfox = getCurfoxConfig();
    return NextResponse.json({
      ok: true,
      service: "adaredi-orders-profit-hub",
      dbMode: getDatabaseMode(),
      curfoxConfigured: curfox.configured,
      counts: {
        orders: store.orders.length,
        pricingRules: store.pricingRules.length,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Health check failed" },
      { status: 500 }
    );
  }
}
