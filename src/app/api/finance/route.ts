import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildFinanceDashboard,
  createFinanceTransaction,
  deleteFinanceTransaction,
  toggleFinanceReconciled,
  updateFinanceTransaction,
} from "@/server/finance";

const createSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  type: z.enum(["income", "expense"]),
  category: z.enum([
    "fabric_raw_materials",
    "tailoring_labor",
    "packaging",
    "marketing_ads",
    "courier_delivery",
    "rent_utilities",
    "salaries",
    "equipment_maintenance",
    "wholesale_income",
    "cod_settlement",
    "gateway_payout",
    "other",
  ]),
  description: z.string().min(2, "Description is required").max(300),
  reference: z.string().max(120).optional().default(""),
  paymentChannel: z.enum([
    "Bank Transfer",
    "Cash",
    "PayHere",
    "Payable",
    "Koko",
    "Mintpay",
    "Royal Express COD",
  ]),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  reconciled: z.boolean().optional().default(true),
  notes: z.string().max(500).optional().nullable(),
});

const putSchema = createSchema.extend({
  id: z.coerce.number().int().positive(),
});

const patchSchema = z.object({
  id: z.coerce.number().int().positive(),
  reconciled: z.boolean(),
});

export async function GET(req: NextRequest) {
  try {
    const daysParam = req.nextUrl.searchParams.get("days");
    const periodDays = daysParam !== null ? Number(daysParam) : 30;
    const safeDays =
      Number.isFinite(periodDays) && periodDays >= 0 ? periodDays : 30;
    const data = await buildFinanceDashboard(safeDays);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load finance" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid finance entry" },
        { status: 400 }
      );
    }

    const created = await createFinanceTransaction(parsed.data);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create finance entry",
      },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = putSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid ledger update" },
        { status: 400 }
      );
    }

    const { id, ...rest } = parsed.data;
    const updated = await updateFinanceTransaction(id, rest);
    return NextResponse.json(updated);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update ledger entry",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid reconciliation payload" },
        { status: 400 }
      );
    }

    const updated = await toggleFinanceReconciled(
      parsed.data.id,
      parsed.data.reconciled
    );
    return NextResponse.json(updated);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update transaction",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const idParam = req.nextUrl.searchParams.get("id");
    const id = Number(idParam);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json(
        { error: "Valid transaction id is required" },
        { status: 400 }
      );
    }
    await deleteFinanceTransaction(id);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to delete transaction",
      },
      { status: 500 }
    );
  }
}
