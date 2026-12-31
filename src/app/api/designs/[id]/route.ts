import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deleteDesign, updateDesign } from "@/server/designs";

const updateDesignSchema = z.object({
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

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateDesignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid design payload" },
        { status: 400 }
      );
    }

    const updated = await updateDesign(Number(id), parsed.data);
    return NextResponse.json(updated);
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
      { error: err instanceof Error ? err.message : "Failed to update design" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteDesign(Number(id));
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("NOT_FOUND:")) {
      return NextResponse.json(
        { error: err.message.replace("NOT_FOUND:", "") },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete design" },
      { status: 500 }
    );
  }
}
