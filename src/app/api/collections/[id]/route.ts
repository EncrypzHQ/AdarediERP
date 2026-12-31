import { NextRequest, NextResponse } from "next/server";
import { deleteCollection } from "@/server/designs";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteCollection(Number(id));
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("NOT_FOUND:")) {
      return NextResponse.json(
        { error: err.message.replace("NOT_FOUND:", "") },
        { status: 404 }
      );
    }
    if (err instanceof Error && err.message.startsWith("IN_USE:")) {
      return NextResponse.json(
        { error: err.message.replace("IN_USE:", "") },
        { status: 409 }
      );
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to delete collection",
      },
      { status: 500 }
    );
  }
}
