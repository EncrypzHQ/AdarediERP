import { NextRequest, NextResponse } from "next/server";
import { syncAllCurfoxStatuses } from "@/server/curfox";

export async function POST(req: NextRequest) {
  try {
    let force = false;
    try {
      const body = await req.json();
      force = Boolean(body?.force);
    } catch {
      // empty body defaults to non-forced background sync
    }

    const result = await syncAllCurfoxStatuses({ force });
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to sync Royal Express statuses",
      },
      { status: 500 }
    );
  }
}
