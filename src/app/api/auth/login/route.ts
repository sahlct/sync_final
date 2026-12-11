import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth";
import { fail } from "@/lib/api-response";
import { issueSessionResponse } from "@/lib/auth-issue";
import { handleApiError } from "@/lib/rbac";

const loginSchema = z.object({
  email: z.string().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Invalid login credentials format", 422, parsed.error.flatten());
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findFirst({
      where: {
        email,
        tenant_id: null,
        is_superadmin: true,
      },
      include: {
        user_roles: {
          where: { status: 1, role: { status: 1, portal_type: "SUPERADMIN" } },
          include: { role: true },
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

    const superRole = user.user_roles[0]?.role;
    if (!superRole) {
      return fail("Superadmin role is not assigned to this account", 403);
    }

    return issueSessionResponse({
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        is_superadmin: true,
      },
      tenant: null,
      role: {
        id: superRole.id,
        name: superRole.name,
        slug: superRole.slug,
        portal_type: superRole.portal_type,
      },
      message: "Superadmin signed in successfully",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
