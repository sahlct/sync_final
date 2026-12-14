import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, verifyAccessToken } from "@/lib/auth";

const TENANT_PORTAL_REGEX = /^\/([^/]+)\/(admin|coach|student|parent)(\/|$)/;

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip static, API routes, and public short meeting rooms (/meet/{code})
  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/meet") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/uploads") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  // 1. Protect Superadmin routes
  if (pathname.startsWith("/superadmin")) {
    if (!session || !session.isSuperadmin || session.activePortal !== "SUPERADMIN") {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    return NextResponse.next();
  }

  // 2. Redirect logged-in Superadmin away from /login
  if (pathname === "/login" && session?.isSuperadmin && session.activePortal === "SUPERADMIN") {
    return NextResponse.redirect(new URL("/superadmin/dashboard", request.url));
  }

  // 3. Protect Tenant Portal routes: /{tenant}/{portal}/...
  const match = pathname.match(TENANT_PORTAL_REGEX);
  if (match) {
    const [, tenantSlug, portalLower] = match;
    const expectedPortal = portalLower.toUpperCase();

    if (!session) {
      return NextResponse.redirect(new URL(`/${tenantSlug}/login`, request.url));
    }

    if (session.tenantSlug !== tenantSlug) {
      return NextResponse.redirect(new URL(`/${tenantSlug}/login`, request.url));
    }

    if (session.activePortal !== expectedPortal) {
      const activeLower = session.activePortal.toLowerCase();
      return NextResponse.redirect(
        new URL(`/${tenantSlug}/${activeLower}/dashboard`, request.url)
      );
    }
    return NextResponse.next();
  }

  // 4. Redirect already-authenticated tenant user from /{tenant}/login to their active portal
  const loginMatch = pathname.match(/^\/([^/]+)\/login$/);
  if (loginMatch && session && session.tenantSlug === loginMatch[1]) {
    const activeLower = session.activePortal.toLowerCase();
    return NextResponse.redirect(
      new URL(`/${session.tenantSlug}/${activeLower}/dashboard`, request.url)
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
