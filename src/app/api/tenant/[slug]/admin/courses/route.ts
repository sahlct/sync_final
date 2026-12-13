import { z } from "zod";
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

const courseSchema = z.object({
  course_name: z.string().min(2, "Course name is required"),
  category: z.string().min(1, "Sports category is required"),
  image: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  price: z.coerce.number().min(0).default(0),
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
    const category = searchParams.get("category") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      ...(status !== undefined ? { status } : {}),
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              { course_name: { contains: search, mode: "insensitive" as const } },
              { category: { contains: search, mode: "insensitive" as const } },
              { description: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.course.count({ where }),
      prisma.course.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          _count: { select: { syllabi: true, batches: true } },
        },
      }),
    ]);

    return ok(items, "Courses fetched", buildPaginationMeta(page, limit, total));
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
      requiredPermission: "admin.courses.create",
    });
    const { body, pendingFile, folderHint } = await parseRequestWithFile(req);
    const parsed = courseSchema.safeParse(body);
    if (!parsed.success) {
      return fail("Validation error", 422, parsed.error.flatten());
    }

    const d = parsed.data;
    const uploadedImage = pendingFile
      ? await uploadPendingFileToCloudinary({
          file: pendingFile,
          tenantSlug: ctx.tenant!.slug,
          folder: folderHint || "courses",
        })
      : undefined;

    const course = await prisma.course.create({
      data: {
        tenant_id: ctx.tenant!.id,
        course_name: d.course_name.trim(),
        category: d.category.trim(),
        image: uploadedImage ?? (d.image || null),
        description: d.description || null,
        price: d.price,
        status: d.status,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
    });

    return ok(course, "Course created successfully", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
