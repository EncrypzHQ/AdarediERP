import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  ERP_SESSION_COOKIE,
  ERP_SESSION_TTL_SECONDS,
  getAuthConfig,
  verifyAdminCredentials,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      username?: string;
      password?: string;
    };
    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    const cfg = getAuthConfig();
    if (!cfg.enabled) {
      return NextResponse.json({ ok: true, authEnabled: false });
    }

    if (!username || !password) {
      return NextResponse.json(
        { ok: false, error: "Username and password are required." },
        { status: 400 }
      );
    }

    if (!verifyAdminCredentials(username, password)) {
      return NextResponse.json(
        { ok: false, error: "Invalid admin username or password." },
        { status: 401 }
      );
    }

    const token = await createSessionToken(cfg.username);
    const isHttps =
      req.headers.get("x-forwarded-proto") === "https" ||
      req.nextUrl.protocol === "https:";

    const res = NextResponse.json({ ok: true, authEnabled: true });
    res.cookies.set(ERP_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: ERP_SESSION_TTL_SECONDS,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Login failed",
      },
      { status: 500 }
    );
  }
}
