import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";

const updateCompanySchema = z.object({
  name: z.string().min(2).optional(),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  logo: z.string().optional().nullable(),
  timezone: z.string().optional(),
  currency: z.string().optional(),
  subscription_plan: z.string().optional(),
  max_users: z.coerce.number().int().min(1).optional(),
  status: z.coerce.number().int().min(0).max(1).optional(),

  admin_user_id: z.string().optional(),
  admin_name: z.string().min(2).optional(),
  admin_email: z.string().email().optional(),
  admin_phone: z.string().optional().nullable(),
  admin_password: z.string().min(6).optional().or(z.literal("")),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(req, { requireSuperadmin: true });
    const { id } = await context.params;
    const company = await prisma.tenant.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            users: true,
            students: true,
            coaches: true,
            parents: true,
            courses: true,
            batches: true,
            venues: true,
          },
        },
        users: {
          where: {
            user_roles: { some: { role: { portal_type: "ADMIN" } } },
          },
          select: {
            id: true,
            full_name: true,
            email: true,
            phone: true,
            status: true,
          },
        },
      },
    });
    if (!company) return fail("Company not found", 404);
    return ok(company);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req, { requireSuperadmin: true });
    const { id } = await context.params;
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = updateCompanySchema.safeParse(body);
    if (!parsed.success) {
      return fail("Validation error", 422, parsed.error.flatten());
    }

    const d = parsed.data;
    const existing = await prisma.tenant.findUnique({ where: { id } });
    if (!existing) return fail("Company not found", 404);

    if (d.slug && d.slug !== existing.slug) {
      const slugConflict = await prisma.tenant.findUnique({
        where: { slug: d.slug },
      });
      if (slugConflict) {
        return fail("Another company already uses this tenant slug", 409);
      }
    }

    const uploadedLogo = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: (d.slug || existing.slug).trim().toLowerCase(),
          folder: folderHint || "logos",
        })
      : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.update({
        where: { id },
        data: {
          ...(d.name ? { name: d.name.trim() } : {}),
          ...(d.slug ? { slug: d.slug.trim().toLowerCase() } : {}),
          ...(d.email !== undefined ? { email: d.email || null } : {}),
          ...(d.phone !== undefined ? { phone: d.phone } : {}),
          ...(d.address !== undefined ? { address: d.address } : {}),
          ...(d.city !== undefined ? { city: d.city } : {}),
          ...(d.state !== undefined ? { state: d.state } : {}),
          ...(d.country !== undefined ? { country: d.country } : {}),
          ...(uploadedLogo !== undefined
            ? { logo: uploadedLogo }
            : d.logo !== undefined
              ? { logo: d.logo || null }
              : {}),
          ...(d.timezone ? { timezone: d.timezone } : {}),
          ...(d.currency ? { currency: d.currency } : {}),
          ...(d.subscription_plan ? { subscription_plan: d.subscription_plan } : {}),
          ...(d.max_users !== undefined ? { max_users: d.max_users } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });

      if (d.admin_user_id) {
        const pwdHash =
          d.admin_password && d.admin_password.length >= 6
            ? await hashPassword(d.admin_password)
            : undefined;
        await tx.user.update({
          where: { id: d.admin_user_id },
          data: {
            ...(d.admin_name ? { full_name: d.admin_name.trim() } : {}),
            ...(d.admin_email
              ? { email: d.admin_email.trim().toLowerCase() }
              : {}),
            ...(d.admin_phone !== undefined ? { phone: d.admin_phone } : {}),
            ...(pwdHash ? { password_hash: pwdHash } : {}),
            updated_by: ctx.user.id,
          },
        });
      }

      return tenant;
    });

    return ok(updated, "Company updated successfully");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(req, { requireSuperadmin: true });
    const { id } = await context.params;
    const existing = await prisma.tenant.findUnique({ where: { id } });
    if (!existing) return fail("Company not found", 404);

    await prisma.tenant.delete({ where: { id } });
    return ok({ id }, "Company deleted successfully");
  } catch (err) {
    return handleApiError(err);
  }
}
