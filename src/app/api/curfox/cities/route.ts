import { NextRequest, NextResponse } from "next/server";
import { searchCurfoxCities } from "@/server/curfox";

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") || "";
    const cities = await searchCurfoxCities(q);
    return NextResponse.json(cities);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "City search failed" },
      { status: 500 }
    );
  }
}
