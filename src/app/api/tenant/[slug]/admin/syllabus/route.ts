import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const syllabusSchema = z.object({
  course_id: z.string().min(1, "Course is required"),
  title: z.string().min(2, "Syllabus title is required"),
  description: z.string().optional().nullable(),
  order_index: z.coerce.number().int().min(1).default(1),
  duration_minutes: z.coerce.number().int().min(5).default(60),
  objectives: z.string().optional().nullable(),
  materials: z.string().optional().nullable(),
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
      allowedPortals: ["ADMIN", "COACH", "STUDENT"],
    });
    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search, status } = parseTableQuery(searchParams);
    const courseId = searchParams.get("course_id") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(courseId ? { course_id: courseId } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" as const } },
              { description: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.syllabus.count({ where }),
      prisma.syllabus.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ course_id: "asc" }, { order_index: "asc" }],
        include: {
          course: { select: { id: true, course_name: true, category: true } },
        },
      }),
    ]);

    return ok(items, "Syllabus list fetched", buildPaginationMeta(page, limit, total));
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
      requiredPermission: "admin.syllabus.create",
    });
    const body = await req.json();
    const parsed = syllabusSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const course = await prisma.course.findFirst({
      where: { id: d.course_id, tenant_id: ctx.tenant!.id },
    });
    if (!course) return fail("Course not found in tenant", 404);

    const item = await prisma.syllabus.create({
      data: {
        tenant_id: ctx.tenant!.id,
        course_id: d.course_id,
        title: d.title.trim(),
        description: d.description || null,
        order_index: d.order_index,
        duration_minutes: d.duration_minutes,
        objectives: d.objectives || null,
        materials: d.materials || null,
        status: d.status,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
      include: { course: { select: { id: true, course_name: true } } },
    });

    return ok(item, "Syllabus unit added", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
