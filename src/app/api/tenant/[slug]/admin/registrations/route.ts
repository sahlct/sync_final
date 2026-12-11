import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const createRegistrationSchema = z.object({
  student_id: z.string().optional(),
  course_id: z.string().min(1, "Course is required"),
  preferred_batch_id: z.string().optional().nullable(),
  preferred_batch_type: z.enum(["GROUP", "SINGLE"]).default("GROUP"),
  selected_plan: z.string().default("single"),
  selected_payment_method: z.string().default("cash"),
  quoted_amount: z.coerce.number().min(0).optional(),
  notes: z.string().optional().nullable(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN", "STUDENT", "PARENT"],
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const approvalStatus = searchParams.get("approval_status") ?? "";
    const courseId = searchParams.get("course_id") ?? "";

    let studentScopeFilter: { student_id?: string | { in: string[] } } = {};
    if (ctx.activePortal === "STUDENT" && ctx.profileIds.studentId) {
      studentScopeFilter = { student_id: ctx.profileIds.studentId };
    } else if (ctx.activePortal === "PARENT" && ctx.profileIds.parentId) {
      const links = await prisma.parentStudent.findMany({
        where: { parent_id: ctx.profileIds.parentId, status: 1 },
        select: { student_id: true },
      });
      studentScopeFilter = { student_id: { in: links.map((l) => l.student_id) } };
    }

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...studentScopeFilter,
      ...(approvalStatus ? { approval_status: approvalStatus } : {}),
      ...(courseId ? { course_id: courseId } : {}),
      ...(search
        ? {
            OR: [
              { student: { std_name: { contains: search, mode: "insensitive" as const } } },
              { course: { course_name: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.registrationRequest.count({ where }),
      prisma.registrationRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          student: {
            select: { id: true, std_name: true, email: true, contact_no: true, std_photo: true },
          },
          course: {
            select: { id: true, course_name: true, category: true, price: true },
          },
          preferred_batch: {
            select: { id: true, batch_name: true, batch_type: true, overall_price: true, offer_price: true },
          },
          assigned_batch: {
            select: { id: true, batch_name: true, batch_type: true },
          },
        },
      }),
    ]);

    return ok(items, "Registration requests fetched", buildPaginationMeta(page, limit, total));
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
      allowedPortals: ["ADMIN", "STUDENT", "PARENT"],
    });
    const body = await req.json();
    const parsed = createRegistrationSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const studentId =
      ctx.activePortal === "STUDENT"
        ? ctx.profileIds.studentId
        : d.student_id;

    if (!studentId) {
      return fail("Student ID is required", 400);
    }

    const course = await prisma.course.findFirst({
      where: { id: d.course_id, tenant_id: ctx.tenant!.id },
    });
    if (!course) return fail("Course not found", 404);

    let quoted = d.quoted_amount ?? Number(course.price);
    if (d.preferred_batch_id) {
      const b = await prisma.batch.findFirst({
        where: { id: d.preferred_batch_id, tenant_id: ctx.tenant!.id },
      });
      if (b) {
        quoted = Number(b.offer_price ?? b.overall_price);
      }
    }

    const created = await prisma.registrationRequest.create({
      data: {
        tenant_id: ctx.tenant!.id,
        student_id: studentId,
        course_id: d.course_id,
        preferred_batch_id: d.preferred_batch_id || null,
        preferred_batch_type: d.preferred_batch_type,
        selected_plan: d.selected_plan,
        selected_payment_method: d.selected_payment_method,
        quoted_amount: quoted,
        notes: d.notes || null,
        approval_status: "PENDING",
        status: 1,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
    });

    return ok(created, "Course registration request submitted", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
