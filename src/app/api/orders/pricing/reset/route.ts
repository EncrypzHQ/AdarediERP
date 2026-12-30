import { NextResponse } from "next/server";
import { mutateStore } from "@/server/db";
import { buildPricingMaps, createDefaultPricingRules } from "@/server/pricing";

export async function POST() {
  try {
    const rules = await mutateStore((store) => {
      store.pricingRules = createDefaultPricingRules();
      return store.pricingRules;
    });
    const maps = buildPricingMaps(rules);
    return NextResponse.json({ ...maps, rules });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reset pricing" },
      { status: 500 }
    );
  }
}
