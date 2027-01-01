import { NextRequest, NextResponse } from "next/server";
import {
  ERP_SESSION_COOKIE,
  getAuthConfig,
  verifySessionToken,
} from "@/lib/auth";

function buildPublicUrl(req: NextRequest, targetPath: string): URL {
  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || req.headers.get("host") || req.nextUrl.host;
  const forwardedProto = req.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const proto =
    forwardedProto ||
    (req.nextUrl.protocol ? req.nextUrl.protocol.replace(/:$/, "") : "http");
  return new URL(targetPath, `${proto}://${host}`);
}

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
        return NextResponse.redirect(buildPublicUrl(req, "/dashboard"));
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

  const loginUrl = buildPublicUrl(req, "/login");
  const nextTarget = `${pathname}${search}`;
  if (nextTarget && nextTarget !== "/") {
    loginUrl.searchParams.set("next", nextTarget);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|images/).*)"],
};
