import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const configured = process.env.APP_ORIGIN;
    if (process.env.NODE_ENV === "production" && !configured) {
      return NextResponse.json({ error: "Application origin is not configured." }, { status: 503, headers });
    }
    const origin = request.headers.get("origin");
    let expected = request.nextUrl.origin;
    if (configured) {
      try {
        const url = new URL(configured);
        if (configured !== url.origin || (process.env.NODE_ENV === "production" && url.protocol !== "https:")) throw new Error();
        expected = url.origin;
      } catch {
        return NextResponse.json({ error: "Application origin is invalid." }, { status: 503, headers });
      }
    }
    if (!origin || origin !== expected || request.headers.get("sec-fetch-site") === "cross-site") {
      return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403, headers });
    }
    const contentType = request.headers.get("content-type");
    const declaredLength = Number(request.headers.get("content-length") || 0);
    if (declaredLength > 750 * 1024) {
      return NextResponse.json({ error: "Request is too large." }, { status: 413, headers });
    }
    // Logout has no body. Every endpoint accepting a body uses JSON.
    if (!request.nextUrl.pathname.endsWith("/logout") && !request.nextUrl.pathname.match(/\/\d+$/) &&
        !contentType?.toLowerCase().startsWith("application/json")) {
      return NextResponse.json({ error: "Send an application/json request." }, { status: 415, headers });
    }
  }
  const response = NextResponse.next();
  Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
  return response;
}

export const config = { matcher: "/api/:path*" };
