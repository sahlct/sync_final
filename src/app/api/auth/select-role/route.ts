import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getSessionFromRequest,
  verifyRoleSelectionToken,
} from "@/lib/auth";
import { fail } from "@/lib/api-response";
import { issueSessionResponse } from "@/lib/auth-issue";
import { handleApiError } from "@/lib/rbac";

const selectRoleSchema = z.object({
  selectionToken: z.string().optional(),
  roleId: z.string().min(1, "Role ID is required"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = selectRoleSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Invalid role selection request", 422, parsed.error.flatten());
    }

    let userId: string | null = null;
    let tenantId: string | null = null;

    if (parsed.data.selectionToken) {
      const tokenData = await verifyRoleSelectionToken(parsed.data.selectionToken);
      if (!tokenData) {
        return fail("Role selection session expired. Please sign in again.", 401);
      }
      userId = tokenData.userId;
      tenantId = tokenData.tenantId;
    } else {
      const currentSession = await getSessionFromRequest(req);
      if (!currentSession) {
        return fail("Authentication required to switch role", 401);
      }
      userId = currentSession.userId;
      tenantId = currentSession.tenantId;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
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
          where: { status: 1, role: { status: 1 } },
          include: {
            role: {
              select: {
                id: true,
                name: true,
                slug: true,
                portal_type: true,
              },
            },
          },
        },
      },
    });

    if (!user || user.status !== 1) {
      return fail("User account not active", 403);
    }

    if (tenantId && (!user.tenant || user.tenant.status !== 1 || user.tenant.id !== tenantId)) {
      return fail("Organization not active", 403);
    }

    const chosen = user.user_roles.find(
      (ur) => ur.role.id === parsed.data.roleId
    )?.role;

    if (!chosen) {
      return fail("You do not have access to the selected role", 403);
    }

    return issueSessionResponse({
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        is_superadmin: user.is_superadmin,
      },
      tenant: user.tenant,
      role: chosen,
      message: `Switched to ${chosen.portal_type} portal`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
