import { NextResponse } from "next/server";
import {
  getDatabaseMeta,
  getDatabaseMode,
  readStore,
  syncStorefrontOrders,
} from "@/server/db";
import { getCurfoxConfig } from "@/server/curfox";
import { getTextLkConfig } from "@/server/textlk";
import { getAuthConfig } from "@/lib/auth";

export async function GET() {
  try {
    const syncInfo = await syncStorefrontOrders();
    const store = await readStore();
    const curfox = getCurfoxConfig();
    const sms = getTextLkConfig();
    const auth = getAuthConfig();
    const dbMeta = getDatabaseMeta();
    return NextResponse.json({
      ok: true,
      service: "adaredi-orders-profit-hub",
      authEnabled: auth.enabled,
      dbMode: getDatabaseMode(),
      dbProvider: dbMeta.provider,
      dbName: dbMeta.database,
      dbHost: dbMeta.host,
      storefrontLinked: syncInfo.storefrontLinked,
      curfoxConfigured: curfox.configured,
      smsConfigured: sms.configured,
      smsSenderId: sms.senderId,
      counts: {
        orders: store.orders.length,
        pricingRules: store.pricingRules.length,
        storefrontOrders: syncInfo.totalStorefrontOrders,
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
