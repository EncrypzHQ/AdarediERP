import { NextResponse } from "next/server";
import { getDatabaseMeta, readStore, syncStorefrontOrders } from "@/server/db";

export async function POST() {
  try {
    const sync = await syncStorefrontOrders({
      force: true,
      resyncMissing: true,
    });
    const store = await readStore();
    const dbMeta = getDatabaseMeta();
    return NextResponse.json({
      ok: true,
      ...sync,
      totalErpOrders: store.orders.length,
      dbProvider: dbMeta.provider,
      dbName: dbMeta.database,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to sync storefront orders",
      },
      { status: 500 }
    );
  }
}
