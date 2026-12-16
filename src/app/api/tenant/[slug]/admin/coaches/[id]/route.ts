import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";
import { syncPortalRoleForUserTx } from "@/lib/tenant-user-helper";

const updateCoachSchema = z.object({
  coach_name: z.string().min(2).optional(),
  coach_photo: z.string().optional().nullable(),
  dob: z.string().optional().nullable(),
  gender: z.string().optional().nullable(),
  email: z.string().email().optional(),
  contact_no: z.string().optional(),
  password: z.string().min(6).optional().or(z.literal("")),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  category: z.array(z.string()).optional(),
  certifications: z.array(z.string()).optional(),
  languages: z.array(z.string()).optional(),
  specialisations: z.array(z.string()).optional(),
  salary_mode: z.enum(["HOUR", "DAY", "MONTHLY", "PER_CLASS"]).optional(),
  salary_amount: z.coerce.number().min(0).optional(),
  role_id: z.string().optional().nullable(),
  status: z.coerce.number().int().min(0).max(1).optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.coaches.view",
    });

    const coach = await prisma.coach.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
      include: {
        batch_coaches: {
          include: {
            batch: {
              include: {
                course: { select: { id: true, course_name: true } },
                venue: { select: { id: true, venue_name: true } },
              },
            },
          },
        },
        payments: {
          orderBy: { created_at: "desc" },
          take: 25,
        },
      },
    });
    if (!coach) return fail("Coach not found", 404);
    return ok(coach);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.coaches.edit",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = updateCoachSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.coach.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Coach not found", 404);

    const d = parsed.data;
    const pwdHash =
      d.password && d.password.length >= 6
        ? await hashPassword(d.password)
        : undefined;
    const uploadedPhoto = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "coaches",
        })
      : undefined;
    const resolvedPhoto =
      uploadedPhoto !== undefined
        ? uploadedPhoto
        : d.coach_photo !== undefined
          ? d.coach_photo || null
          : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.user_id },
        data: {
          ...(d.coach_name ? { full_name: d.coach_name.trim() } : {}),
          ...(d.contact_no ? { phone: d.contact_no } : {}),
          ...(resolvedPhoto !== undefined ? { avatar: resolvedPhoto } : {}),
          ...(d.email ? { email: d.email.trim().toLowerCase() } : {}),
          ...(pwdHash ? { password_hash: pwdHash } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });

      if (d.role_id) {
        await syncPortalRoleForUserTx({
          tx,
          tenantId: ctx.tenant!.id,
          userId: existing.user_id,
          portalType: "COACH",
          roleId: d.role_id,
          actorId: ctx.user.id,
        });
      }

      return tx.coach.update({
        where: { id },
        data: {
          ...(d.coach_name ? { coach_name: d.coach_name.trim() } : {}),
          ...(resolvedPhoto !== undefined ? { coach_photo: resolvedPhoto } : {}),
          ...(d.dob !== undefined ? { dob: d.dob ? new Date(d.dob) : null } : {}),
          ...(d.gender !== undefined ? { gender: d.gender } : {}),
          ...(d.email ? { email: d.email.trim().toLowerCase() } : {}),
          ...(d.contact_no ? { contact_no: d.contact_no } : {}),
          ...(d.address !== undefined ? { address: d.address } : {}),
          ...(d.city !== undefined ? { city: d.city } : {}),
          ...(d.category !== undefined ? { category: d.category } : {}),
          ...(d.certifications !== undefined ? { certifications: d.certifications } : {}),
          ...(d.languages !== undefined ? { languages: d.languages } : {}),
          ...(d.specialisations !== undefined ? { specialisations: d.specialisations } : {}),
          ...(d.salary_mode ? { salary_mode: d.salary_mode } : {}),
          ...(d.salary_amount !== undefined ? { salary_amount: d.salary_amount } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });
    });

    return ok(updated, "Coach updated successfully");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.coaches.delete",
    });
    const existing = await prisma.coach.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Coach not found", 404);

    await prisma.coach.delete({ where: { id } });
    return ok({ id }, "Coach deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
