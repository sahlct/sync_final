import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const createAdminUserSchema = z.object({
  full_name: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email is required"),
  phone: z.string().optional().nullable(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role_ids: z.array(z.string()).min(1, "Select at least one Admin role"),
  status: z.coerce.number().int().min(0).max(1).default(1),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.roles.view",
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status } = parseTableQuery(searchParams);
    const roleId = searchParams.get("role_id") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(status !== undefined ? { status } : {}),
      user_roles: {
        some: {
          status: 1,
          ...(roleId ? { role_id: roleId } : {}),
          role: {
            portal_type: "ADMIN" as const,
            status: 1,
          },
        },
      },
      ...(search
        ? {
            OR: [
              { full_name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ created_at: "desc" }],
        select: {
          id: true,
          full_name: true,
          email: true,
          phone: true,
          avatar: true,
          status: true,
          last_login_at: true,
          created_at: true,
          user_roles: {
            where: {
              status: 1,
              role: { portal_type: "ADMIN", status: 1 },
            },
            include: {
              role: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  portal_type: true,
                  is_system: true,
                  _count: { select: { role_permissions: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    return ok(users, "Admin users fetched", buildPaginationMeta(page, limit, total));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.roles.create",
    });

    const body = await req.json();
    const parsed = createAdminUserSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Validation error", 422, parsed.error.flatten());
    }

    const d = parsed.data;
    const tenantId = ctx.tenant!.id;
    const normalizedEmail = d.email.trim().toLowerCase();

    const existingUser = await prisma.user.findUnique({
      where: {
        tenant_id_email: { tenant_id: tenantId, email: normalizedEmail },
      },
      select: { id: true },
    });
    if (existingUser) {
      return fail("A user with this email already exists in this academy", 409);
    }

    const uniqueRoleIds = Array.from(new Set(d.role_ids));
    const roles = await prisma.role.findMany({
      where: {
        id: { in: uniqueRoleIds },
        tenant_id: tenantId,
        portal_type: "ADMIN",
        status: 1,
      },
      select: { id: true },
    });

    if (roles.length !== uniqueRoleIds.length) {
      return fail(
        "Only active Admin portal roles can be assigned when creating Admin users",
        400
      );
    }

    const passwordHash = await hashPassword(d.password);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          tenant_id: tenantId,
          full_name: d.full_name.trim(),
          email: normalizedEmail,
          phone: d.phone?.trim() || null,
          password_hash: passwordHash,
          status: d.status,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      await tx.userRole.createMany({
        data: roles.map((r) => ({
          user_id: user.id,
          role_id: r.id,
          tenant_id: tenantId,
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        })),
      });

      return user;
    });

    return ok(
      { id: created.id, full_name: created.full_name, email: created.email },
      "Admin user created successfully",
      undefined,
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
