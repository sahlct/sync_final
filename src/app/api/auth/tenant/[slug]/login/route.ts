import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { signRoleSelectionToken, verifyPassword } from "@/lib/auth";
import { fail, ok } from "@/lib/api-response";
import { issueSessionResponse } from "@/lib/auth-issue";
import { handleApiError } from "@/lib/rbac";

const tenantLoginSchema = z.object({
  email: z.string().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
  roleId: z.string().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const body = await req.json();
    const parsed = tenantLoginSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Invalid login credentials format", 422, parsed.error.flatten());
    }

    const tenant = await prisma.tenant.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        logo: true,
        timezone: true,
        currency: true,
        status: true,
      },
    });

    if (!tenant || tenant.status !== 1) {
      return fail("Organization not found or inactive", 404);
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: {
        tenant_id_email: {
          tenant_id: tenant.id,
          email,
        },
      },
      include: {
        user_roles: {
          where: { status: 1, role: { status: 1 } },
          include: {
            role: {
              select: {
                id: true,
                name: true,
                slug: true,
                portal_type: true,
                description: true,
              },
            },
          },
        },
      },
    });

    if (!user || user.status !== 1) {
      return fail("Invalid email or password", 401);
    }

    const valid = await verifyPassword(parsed.data.password, user.password_hash);
    if (!valid) {
      return fail("Invalid email or password", 401);
    }

    const availableRoles = user.user_roles.map((ur) => ur.role);
    if (availableRoles.length === 0) {
      return fail("No active portal role assigned to this user", 403);
    }

    // If caller already selected a roleId or user has only 1 role
    if (parsed.data.roleId) {
      const chosen = availableRoles.find((r) => r.id === parsed.data.roleId);
      if (!chosen) {
        return fail("Selected role is not assigned to this user", 403);
      }
      return issueSessionResponse({
        user: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          is_superadmin: false,
        },
        tenant,
        role: chosen,
        message: `Signed in to ${chosen.portal_type} portal`,
      });
    }

    if (availableRoles.length === 1) {
      const onlyRole = availableRoles[0];
      return issueSessionResponse({
        user: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          is_superadmin: false,
        },
        tenant,
        role: onlyRole,
        message: `Signed in to ${onlyRole.portal_type} portal`,
      });
    }

    // Multiple roles -> ask user to select portal/role
    const selectionToken = await signRoleSelectionToken({
      userId: user.id,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
    });

    return ok(
      {
        requiresRoleSelection: true,
        selectionToken,
        tenant,
        user: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
        },
        availableRoles,
      },
      "Please select which portal role you want to enter"
    );
  } catch (err) {
    return handleApiError(err);
  }
}
