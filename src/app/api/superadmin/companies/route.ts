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
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";
import { provisionTenantDefaults } from "@/lib/tenant-bootstrap";

const createCompanySchema = z.object({
  name: z.string().min(2, "Company name is required"),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens only"),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  country: z.string().optional(),
  logo: z.string().optional(),
  timezone: z.string().min(1).default("UTC"),
  currency: z.string().min(1).default("USD"),
  subscription_plan: z.string().default("PRO"),
  max_users: z.coerce.number().int().min(1).default(500),
  status: z.coerce.number().int().min(0).max(1).default(1),

  // Company Superadmin account
  admin_name: z.string().min(2, "Company admin name is required"),
  admin_email: z.string().email("Valid company admin email is required"),
  admin_phone: z.string().optional(),
  admin_password: z.string().min(6, "Admin password must be at least 6 characters"),
});

export async function GET(req: Request) {
  try {
    await requireAuth(req, { requireSuperadmin: true });
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status } = parseTableQuery(searchParams);

    const where = {
      ...(status !== undefined ? { status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { slug: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { city: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.tenant.count({ where }),
      prisma.tenant.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          _count: {
            select: {
              users: true,
              students: true,
              coaches: true,
              courses: true,
              batches: true,
            },
          },
          users: {
            where: {
              user_roles: {
                some: { role: { portal_type: "ADMIN" } },
              },
            },
            take: 1,
            select: {
              id: true,
              full_name: true,
              email: true,
              phone: true,
            },
          },
        },
      }),
    ]);

    return ok(items, "Companies fetched", buildPaginationMeta(page, limit, total));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req, { requireSuperadmin: true });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = createCompanySchema.safeParse(body);
    if (!parsed.success) {
      return fail("Validation error", 422, parsed.error.flatten());
    }

    const d = parsed.data;
    const cleanSlug = d.slug.trim().toLowerCase();
    const existingSlug = await prisma.tenant.findUnique({
      where: { slug: cleanSlug },
    });
    if (existingSlug) {
      return fail("A company with this tenant slug already exists", 409);
    }

    const adminHash = await hashPassword(d.admin_password);
    const uploadedLogo = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: cleanSlug,
          folder: folderHint || "logos",
        })
      : undefined;

    const created = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: d.name.trim(),
          slug: cleanSlug,
          email: d.email || null,
          phone: d.phone || null,
          address: d.address || null,
          city: d.city || null,
          state: d.state || null,
          country: d.country || null,
          logo: uploadedLogo ?? (d.logo || null),
          timezone: d.timezone,
          currency: d.currency,
          subscription_plan: d.subscription_plan,
          max_users: d.max_users,
          status: d.status,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      const roles = await provisionTenantDefaults(tx, tenant.id, ctx.user.id);

      const adminUser = await tx.user.create({
        data: {
          tenant_id: tenant.id,
          email: d.admin_email.trim().toLowerCase(),
          password_hash: adminHash,
          full_name: d.admin_name.trim(),
          phone: d.admin_phone || null,
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      await tx.userRole.create({
        data: {
          user_id: adminUser.id,
          role_id: roles.ADMIN,
          tenant_id: tenant.id,
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      return tenant;
    },
    { maxWait: 10000, timeout: 30000 }
    );

    return ok(created, "Company and company admin created successfully", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
