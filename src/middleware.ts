import { NextRequest, NextResponse } from "next/server";
import {
  ERP_SESSION_COOKIE,
  getAuthConfig,
  verifySessionToken,
} from "@/lib/auth";

export async function middleware(req: NextRequest) {
  const cfg = getAuthConfig();
  if (!cfg.enabled) {
    return NextResponse.next();
  }

  const { pathname, search } = req.nextUrl;

  // Allow public auth endpoints and login page
  if (
    pathname === "/login" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/images/") ||
    pathname === "/icon.svg" ||
    pathname === "/favicon.ico"
  ) {
    if (pathname === "/login") {
      const existingToken = req.cookies.get(ERP_SESSION_COOKIE)?.value;
      if (existingToken && (await verifySessionToken(existingToken))) {
        return NextResponse.redirect(new URL("/dashboard", req.url));
      }
    }
    return NextResponse.next();
  }

  const token = req.cookies.get(ERP_SESSION_COOKIE)?.value;
  const valid = await verifySessionToken(token);
  if (valid) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized. Please sign in to Adaredi ERP." },
      { status: 401 }
    );
  }

  const loginUrl = new URL("/login", req.url);
  const nextTarget = `${pathname}${search}`;
  if (nextTarget && nextTarget !== "/") {
    loginUrl.searchParams.set("next", nextTarget);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|images/).*)"],
};
