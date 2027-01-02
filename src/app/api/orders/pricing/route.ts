import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mutateStore, readStore } from "@/server/db";
import { buildPricingMaps } from "@/server/pricing";

export async function GET() {
  try {
    const store = await readStore();
    const maps = buildPricingMaps(store.pricingRules);
    return NextResponse.json({
      ...maps,
      rules: store.pricingRules,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load pricing" },
      { status: 500 }
    );
  }
}

const updateRuleSchema = z.array(
  z.object({
    itemKey: z.string().min(1),
    sellingPrice: z.coerce.number().min(0),
    unitCost: z.coerce.number().min(0).optional(),
    unitProfit: z.coerce.number().min(0).optional(),
  })
);

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = updateRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid pricing rules payload" },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const rules = await mutateStore((store) => {
      for (const upd of parsed.data) {
        const rule = store.pricingRules.find(
          (r) => r.itemKey.toLowerCase() === upd.itemKey.toLowerCase()
        );
        if (rule) {
          rule.sellingPrice = upd.sellingPrice;
          rule.unitProfit =
            upd.unitCost !== undefined
              ? Math.max(
                  0,
                  Math.round((upd.sellingPrice - upd.unitCost) * 100) / 100
                )
              : Math.max(0, upd.unitProfit ?? rule.unitProfit);
          rule.updatedAt = now;
        }
      }
      return store.pricingRules;
    });

    const maps = buildPricingMaps(rules);
    return NextResponse.json({ ...maps, rules });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update pricing" },
      { status: 500 }
    );
  }
}
