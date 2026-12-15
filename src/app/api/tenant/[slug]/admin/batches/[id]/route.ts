import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import {
  parseRequestWithFile,
  uploadPendingFileToCloudinary,
} from "@/lib/request-upload";
import {
  normalizeCountryPaymentConfig,
  resolveBatchAgeFields,
} from "@/lib/batch-helpers";

const updateBatchSchema = z.object({
  batch_name: z.string().min(2).optional(),
  course_id: z.string().optional(),
  batch_type: z.enum(["GROUP", "SINGLE"]).optional(),
  skill_level: z.string().optional().nullable(),
  age_group: z.string().optional().nullable(),
  age_group_type: z.enum(["SINGLE", "RANGE", "BELOW", "ABOVE"]).optional(),
  single_age: z.coerce.number().int().min(0).max(100).optional().nullable(),
  age_start: z.coerce.number().int().min(0).max(100).optional().nullable(),
  age_end: z.coerce.number().int().min(0).max(100).optional().nullable(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).optional(),
  strength: z.coerce.number().int().min(1).optional(),
  description: z.string().optional().nullable(),
  batch_image: z.string().optional().nullable(),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  class_count: z.coerce.number().int().min(0).optional(),
  duration: z.coerce.number().int().min(5).optional(),
  class_pattern: z.array(z.string()).optional(),
  pattern_times: z.array(z.any()).optional(),
  coach_ids: z.array(z.string()).optional(),
  venue_id: z.string().optional().nullable(),
  venue_ids: z.array(z.string()).optional(),
  overall_price: z.coerce.number().min(0).optional(),
  offer_price: z.coerce.number().min(0).optional().nullable(),
  fee_plans: z.any().optional(),
  allowed_payment_methods: z.array(z.string()).optional(),
  payment_gateways: z.any().optional(),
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
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });

    const batch = await prisma.batch.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
      include: {
        course: { include: { syllabi: { orderBy: { order_index: "asc" } } } },
        venue: true,
        batch_venues: {
          where: { status: 1 },
          include: { venue: true },
        },
        batch_coaches: {
          include: { coach: true },
        },
        enrollments: {
          include: {
            student: {
              select: {
                id: true,
                std_name: true,
                email: true,
                contact_no: true,
                std_photo: true,
              },
            },
          },
        },
        class_schedules: {
          orderBy: { schedule_date: "asc" },
          include: {
            syllabus: { select: { id: true, title: true } },
            coach: { select: { id: true, coach_name: true } },
            venue: { select: { id: true, venue_name: true } },
          },
        },
      },
    });

    if (!batch) return fail("Batch not found", 404);
    return ok(batch);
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
      requiredPermission: "admin.batches.edit",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = updateBatchSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const existing = await prisma.batch.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Batch not found", 404);

    const d = parsed.data;
    const uploadedImage = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "batches",
        })
      : undefined;

    const nextType = d.batch_type ?? existing.batch_type;
    const resolvedStrength =
      nextType === "SINGLE"
        ? 1
        : d.strength !== undefined
        ? Math.max(1, d.strength)
        : existing.strength;

    const hasAgeUpdate =
      d.age_group_type !== undefined ||
      d.single_age !== undefined ||
      d.age_start !== undefined ||
      d.age_end !== undefined;
    const ageResolved = hasAgeUpdate
      ? resolveBatchAgeFields({
          age_group_type: d.age_group_type ?? existing.age_group_type,
          single_age: d.single_age,
          age_start: d.age_start ?? existing.age_start,
          age_end: d.age_end ?? existing.age_end,
          age_group: d.age_group ?? existing.age_group,
        })
      : null;
    if (ageResolved && !ageResolved.ok) {
      return fail(ageResolved.error, 422);
    }

    const resolvedPatterns =
      d.class_pattern !== undefined
        ? d.class_pattern.length
          ? d.class_pattern
          : Array.isArray(d.pattern_times)
            ? Array.from(
                new Set(
                  d.pattern_times
                    .map((pt) =>
                      typeof pt === "object" && pt && "pattern" in pt
                        ? String((pt as { pattern: unknown }).pattern)
                        : ""
                    )
                    .filter(Boolean)
                )
              )
            : []
        : undefined;

    const resolvedVenueIds =
      d.venue_ids !== undefined
        ? Array.from(new Set(d.venue_ids.filter(Boolean)))
        : d.venue_id !== undefined
          ? d.venue_id
            ? [d.venue_id]
            : []
          : undefined;

    const normalizedPayments =
      d.allowed_payment_methods !== undefined || d.payment_gateways !== undefined
        ? normalizeCountryPaymentConfig(
            ctx.tenant!.country,
            ctx.tenant!.currency,
            d.allowed_payment_methods ?? existing.allowed_payment_methods,
            d.payment_gateways ?? existing.payment_gateways
          )
        : null;

    const updated = await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.update({
        where: { id },
        data: {
          ...(d.batch_name ? { batch_name: d.batch_name.trim() } : {}),
          ...(d.course_id ? { course_id: d.course_id } : {}),
          ...(d.batch_type ? { batch_type: d.batch_type } : {}),
          ...(d.skill_level !== undefined ? { skill_level: d.skill_level } : {}),
          ...(ageResolved
            ? {
                age_group: ageResolved.age_group,
                age_group_type: ageResolved.age_group_type,
                age_start: ageResolved.age_start,
                age_end: ageResolved.age_end,
              }
            : d.age_group !== undefined
              ? { age_group: d.age_group }
              : {}),
          ...(d.visibility ? { visibility: d.visibility } : {}),
          strength: resolvedStrength,
          ...(d.description !== undefined ? { description: d.description } : {}),
          ...(uploadedImage !== undefined
            ? { batch_image: uploadedImage }
            : d.batch_image !== undefined
              ? { batch_image: d.batch_image || null }
              : {}),
          ...(d.start_date !== undefined
            ? { start_date: d.start_date ? new Date(d.start_date) : null }
            : {}),
          ...(d.end_date !== undefined
            ? { end_date: d.end_date ? new Date(d.end_date) : null }
            : {}),
          ...(d.class_count !== undefined ? { class_count: d.class_count } : {}),
          ...(d.duration !== undefined ? { duration: d.duration } : {}),
          ...(resolvedPatterns !== undefined ? { class_pattern: resolvedPatterns } : {}),
          ...(d.pattern_times !== undefined ? { pattern_times: d.pattern_times } : {}),
          ...(resolvedVenueIds !== undefined
            ? { venue_id: resolvedVenueIds[0] ?? null }
            : {}),
          ...(d.overall_price !== undefined ? { overall_price: d.overall_price } : {}),
          ...(d.offer_price !== undefined ? { offer_price: d.offer_price } : {}),
          ...(d.fee_plans !== undefined ? { fee_plans: d.fee_plans } : {}),
          ...(normalizedPayments
            ? {
                allowed_payment_methods: normalizedPayments.allowed_payment_methods,
                payment_gateways:
                  normalizedPayments.payment_gateways as unknown as Prisma.InputJsonValue,
              }
            : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updated_by: ctx.user.id,
        },
      });

      if (resolvedVenueIds !== undefined) {
        await tx.batchVenue.deleteMany({
          where: { batch_id: id, tenant_id: ctx.tenant!.id },
        });
        if (resolvedVenueIds.length > 0) {
          await tx.batchVenue.createMany({
            data: resolvedVenueIds.map((vid, idx) => ({
              tenant_id: ctx.tenant!.id,
              batch_id: id,
              venue_id: vid,
              is_primary: idx === 0,
              status: 1,
              created_by: ctx.user.id,
              updated_by: ctx.user.id,
            })),
          });
        }
      }

      if (d.coach_ids !== undefined) {
        await tx.batchCoach.deleteMany({
          where: { batch_id: id, tenant_id: ctx.tenant!.id },
        });
        for (let i = 0; i < d.coach_ids.length; i++) {
          await tx.batchCoach.create({
            data: {
              tenant_id: ctx.tenant!.id,
              batch_id: id,
              coach_id: d.coach_ids[i],
              is_primary: i === 0,
              status: 1,
              created_by: ctx.user.id,
              updated_by: ctx.user.id,
            },
          });
        }
      }

      return batch;
    });

    return ok(updated, "Batch updated successfully");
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
      requiredPermission: "admin.batches.delete",
    });
    const existing = await prisma.batch.findFirst({
      where: { id, tenant_id: ctx.tenant!.id },
    });
    if (!existing) return fail("Batch not found", 404);

    await prisma.batch.delete({ where: { id } });
    return ok({ id }, "Batch deleted");
  } catch (err) {
    return handleApiError(err);
  }
}
