import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createDesign, listDesigns } from "@/server/designs";

const designPayloadSchema = z.object({
  designCode: z
    .string()
    .trim()
    .min(1, "Design code is required")
    .max(80, "Design code must be 80 characters or fewer"),
  name: z.string().trim().max(200).optional().nullable(),
  collectionId: z.coerce
    .number()
    .int()
    .positive("Please select a collection"),
  imageUrl: z
    .string()
    .trim()
    .min(1, "Picture of design is required")
    .max(8_000_000, "Design image is too large (max ~6 MB)"),
});

export async function GET(req: NextRequest) {
  try {
    const colParam = req.nextUrl.searchParams.get("collectionId");
    const collectionId = colParam ? Number(colParam) : null;
    const designs = await listDesigns(
      collectionId && Number.isFinite(collectionId) ? collectionId : null
    );
    return NextResponse.json(designs);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load designs" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = designPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid design payload" },
        { status: 400 }
      );
    }

    const created = await createDesign(parsed.data);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("INVALID:")) {
      return NextResponse.json(
        { error: err.message.replace("INVALID:", "") },
        { status: 400 }
      );
    }
    if (err instanceof Error && err.message.startsWith("DUPLICATE:")) {
      return NextResponse.json(
        { error: err.message.replace("DUPLICATE:", "") },
        { status: 409 }
      );
    }
    if (err instanceof Error && err.message.startsWith("NOT_FOUND:")) {
      return NextResponse.json(
        { error: err.message.replace("NOT_FOUND:", "") },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add design" },
      { status: 500 }
    );
  }
}
