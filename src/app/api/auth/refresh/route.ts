import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { REFRESH_COOKIE_NAME, verifyRefreshToken } from "@/lib/auth";
import { fail } from "@/lib/api-response";
import { issueSessionResponse } from "@/lib/auth-issue";
import { handleApiError } from "@/lib/rbac";

export async function POST(req: Request) {
  try {
    let refreshToken: string | null = null;
    try {
      const body = await req.json();
      if (body?.refreshToken) refreshToken = String(body.refreshToken);
    } catch {
      // ignore empty body
    }

    if (!refreshToken) {
      const cookieStore = await cookies();
      refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value ?? null;
    }

    if (!refreshToken) {
      return fail("Refresh token required", 401);
    }

    const decoded = await verifyRefreshToken(refreshToken);
    if (!decoded) {
      return fail("Invalid or expired refresh token", 401);
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        tenant: {
          select: {
            id: true,
            slug: true,
            name: true,
            logo: true,
            timezone: true,
            currency: true,
            status: true,
          },
        },
        user_roles: {
          where: { status: 1, role_id: decoded.activeRoleId, role: { status: 1 } },
          include: {
            role: {
              select: { id: true, name: true, slug: true, portal_type: true },
            },
          },
        },
      },
    });

    if (!user || user.status !== 1 || !user.user_roles[0]) {
      return fail("Account or role no longer active", 401);
    }

    if (user.tenant && user.tenant.status !== 1) {
      return fail("Organization inactive", 403);
    }

    return issueSessionResponse({
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        is_superadmin: user.is_superadmin,
      },
      tenant: user.tenant,
      role: user.user_roles[0].role,
      message: "Session refreshed",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
