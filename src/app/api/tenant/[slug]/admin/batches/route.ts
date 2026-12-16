import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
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
import {
  AUTO_GENERATED_SCHEDULE_NOTE,
  generateScheduleSessionsFromPatterns,
  type PatternTimeSlot,
} from "@/lib/schedule-generator";
import {
  normalizeCountryPaymentConfig,
  resolveBatchAgeFields,
} from "@/lib/batch-helpers";

const patternTimeSchema = z.object({
  pattern: z.string(),
  day: z.string().optional().default(""),
  week: z.string().optional(),
  date: z.string().optional(),
  start_time: z.string(),
  end_time: z.string(),
  duration: z.coerce.number().int().min(1).default(60),
});

const batchSchema = z.object({
  // Section 1: General
  batch_name: z.string().min(2, "Batch name is required"),
  course_id: z.string().min(1, "Course is required"),
  batch_type: z.enum(["GROUP", "SINGLE"]).default("GROUP"),
  skill_level: z.string().optional().nullable(),
  age_group: z.string().optional().nullable(),
  age_group_type: z.enum(["SINGLE", "RANGE", "BELOW", "ABOVE"]).optional(),
  single_age: z.coerce.number().int().min(0).max(100).optional().nullable(),
  age_start: z.coerce.number().int().min(0).max(100).optional().nullable(),
  age_end: z.coerce.number().int().min(0).max(100).optional().nullable(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC"),
  strength: z.coerce.number().int().min(1).default(10),
  description: z.string().optional().nullable(),
  batch_image: z.string().optional().nullable(),

  // Section 2: Class Schedule
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  class_count: z.coerce.number().int().min(0).default(0),
  duration: z.coerce.number().int().min(5).default(60),
  class_pattern: z.array(z.string()).default([]),
  pattern_times: z.array(patternTimeSchema).default([]),
  auto_generate_schedules: z.boolean().optional().default(false),

  // Section 3: Connect Coaches
  coach_ids: z.array(z.string()).default([]),

  // Section 4: Facility / Venue
  venue_id: z.string().optional().nullable(),
  venue_ids: z.array(z.string()).default([]),

  // Section 5: Fee Setup
  overall_price: z.coerce.number().min(0).default(0),
  offer_price: z.coerce.number().min(0).optional().nullable(),
  fee_plans: z.any().optional(),
  allowed_payment_methods: z.array(z.string()).default(["cash"]),
  payment_gateways: z.any().optional(),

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
      allowedPortals: ["ADMIN", "COACH", "STUDENT", "PARENT"],
    });
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status } = parseTableQuery(searchParams);
    const courseId = searchParams.get("course_id") ?? "";
    const batchType = searchParams.get("batch_type") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(courseId ? { course_id: courseId } : {}),
      ...(batchType ? { batch_type: batchType as "GROUP" | "SINGLE" } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(search
        ? {
            OR: [
              { batch_name: { contains: search, mode: "insensitive" as const } },
              { skill_level: { contains: search, mode: "insensitive" as const } },
              { age_group: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.batch.count({ where }),
      prisma.batch.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          course: { select: { id: true, course_name: true, category: true } },
          venue: {
            select: {
              id: true,
              venue_name: true,
              venue_type: true,
              image: true,
              city: true,
            },
          },
          batch_venues: {
            where: { status: 1 },
            include: {
              venue: {
                select: {
                  id: true,
                  venue_name: true,
                  venue_type: true,
                  image: true,
                  city: true,
                },
              },
            },
          },
          batch_coaches: {
            where: { status: 1 },
            include: {
              coach: {
                select: {
                  id: true,
                  coach_name: true,
                  email: true,
                  coach_photo: true,
                },
              },
            },
          },
          _count: {
            select: { enrollments: true, class_schedules: true },
          },
        },
      }),
    ]);

    return ok(items, "Batches fetched", buildPaginationMeta(page, limit, total));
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
      requiredPermission: "admin.batches.create",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = batchSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const tenantId = ctx.tenant!.id;

    const course = await prisma.course.findFirst({
      where: { id: d.course_id, tenant_id: tenantId },
    });
    if (!course) return fail("Selected course not found", 404);

    const uploadedImage = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "batches",
        })
      : undefined;

    // Enforce Single type batch strength = 1
    const resolvedStrength = d.batch_type === "SINGLE" ? 1 : Math.max(1, d.strength);
    const resolvedVenueIds = Array.from(
      new Set(
        d.venue_ids.length
          ? d.venue_ids
          : d.venue_id
            ? [d.venue_id]
            : []
      )
    );
    const normalizedPayments = normalizeCountryPaymentConfig(
      ctx.tenant!.country,
      ctx.tenant!.currency,
      d.allowed_payment_methods,
      d.payment_gateways
    );
    const resolvedPatterns = d.class_pattern.length
      ? d.class_pattern
      : Array.from(new Set(d.pattern_times.map((pt) => pt.pattern).filter(Boolean)));
    const ageResolved = resolveBatchAgeFields({
      age_group_type: d.age_group_type,
      single_age: d.single_age,
      age_start: d.age_start,
      age_end: d.age_end,
      age_group: d.age_group,
    });
    if (!ageResolved.ok) {
      return fail(ageResolved.error, 422);
    }

    const created = await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.create({
        data: {
          tenant_id: tenantId,
          course_id: d.course_id,
          venue_id: resolvedVenueIds[0] ?? null,
          batch_name: d.batch_name.trim(),
          batch_type: d.batch_type,
          skill_level: d.skill_level || null,
          age_group: ageResolved.age_group,
          age_group_type: ageResolved.age_group_type,
          age_start: ageResolved.age_start,
          age_end: ageResolved.age_end,
          visibility: d.visibility,
          strength: resolvedStrength,
          description: d.description || null,
          batch_image: uploadedImage ?? (d.batch_image || null),
          start_date: d.start_date ? new Date(d.start_date) : null,
          end_date: d.end_date ? new Date(d.end_date) : null,
          class_count: d.class_count,
          duration: d.duration,
          class_pattern: resolvedPatterns,
          pattern_times: d.pattern_times,
          overall_price: d.overall_price,
          offer_price: d.offer_price ?? null,
          fee_plans: d.fee_plans ?? {},
          allowed_payment_methods: normalizedPayments.allowed_payment_methods,
          payment_gateways: normalizedPayments.payment_gateways as unknown as Prisma.InputJsonValue,
          status: d.status,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      for (let i = 0; i < d.coach_ids.length; i++) {
        await tx.batchCoach.create({
          data: {
            tenant_id: tenantId,
            batch_id: batch.id,
            coach_id: d.coach_ids[i],
            is_primary: i === 0,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          },
        });
      }

      if (resolvedVenueIds.length > 0) {
        await tx.batchVenue.createMany({
          data: resolvedVenueIds.map((vid, idx) => ({
            tenant_id: tenantId,
            batch_id: batch.id,
            venue_id: vid,
            is_primary: idx === 0,
            status: 1,
            created_by: ctx.user.id,
            updated_by: ctx.user.id,
          })),
        });
      }

      if (
        d.auto_generate_schedules &&
        d.start_date &&
        d.end_date &&
        d.pattern_times.length > 0
      ) {
        const syllabi = await tx.syllabus.findMany({
          where: { course_id: d.course_id, tenant_id: tenantId, status: 1 },
          orderBy: { order_index: "asc" },
        });
        const generated = generateScheduleSessionsFromPatterns({
          startDate: new Date(d.start_date),
          endDate: new Date(d.end_date),
          maxClasses: d.class_count,
          classPatterns: resolvedPatterns,
          patternTimes: d.pattern_times as PatternTimeSlot[],
          defaultDuration: d.duration,
        });

        for (let idx = 0; idx < generated.length; idx++) {
          const slot = generated[idx];
          const syll = syllabi.length ? syllabi[idx % syllabi.length] : null;
          await tx.classSchedule.create({
            data: {
              tenant_id: tenantId,
              batch_id: batch.id,
              course_id: d.course_id,
              syllabus_id: syll?.id ?? null,
              coach_id: d.coach_ids[0] ?? null,
              venue_id: resolvedVenueIds[0] ?? null,
              title: syll ? `Session ${idx + 1}: ${syll.title}` : `Session ${idx + 1}`,
              schedule_date: slot.schedule_date,
              start_time: slot.start_time,
              end_time: slot.end_time,
              duration: slot.duration,
              session_status: "PENDING",
              notes: AUTO_GENERATED_SCHEDULE_NOTE,
              status: 1,
              created_by: ctx.user.id,
              updated_by: ctx.user.id,
            },
          });
        }
      }

      return batch;
    });

    return ok(created, "Batch created successfully", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
