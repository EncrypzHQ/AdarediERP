import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createCollection, listCollections } from "@/server/designs";

const createCollectionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Collection name is required")
    .max(200, "Collection name is too long"),
  description: z.string().trim().max(500).optional().nullable(),
});

export async function GET() {
  try {
    const collections = await listCollections();
    return NextResponse.json(collections);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load collections",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createCollectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid collection data" },
        { status: 400 }
      );
    }

    const created = await createCollection(parsed.data);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("DUPLICATE:")) {
      return NextResponse.json(
        { error: err.message.replace("DUPLICATE:", "") },
        { status: 409 }
      );
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create collection",
      },
      { status: 500 }
    );
  }
}
