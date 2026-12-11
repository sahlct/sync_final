import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["PARENT"],
    });

    if (!ctx.profileIds.parentId) {
      return fail("Parent profile not found", 404);
    }

    const links = await prisma.parentStudent.findMany({
      where: {
        parent_id: ctx.profileIds.parentId,
        tenant_id: ctx.tenant!.id,
        status: 1,
      },
      include: {
        student: {
          include: {
            enrollments: {
              where: { status: 1 },
              include: {
                batch: {
                  include: {
                    course: { select: { id: true, course_name: true, category: true } },
                    venue: { select: { id: true, venue_name: true } },
                    class_schedules: {
                      where: { status: 1 },
                      orderBy: { schedule_date: "asc" },
                      take: 10,
                      include: {
                        coach: { select: { coach_name: true } },
                        syllabus: { select: { title: true } },
                      },
                    },
                  },
                },
                fee_transactions: {
                  orderBy: { payment_date: "desc" },
                },
              },
            },
            attendances: {
              orderBy: { marked_at: "desc" },
              take: 30,
              include: {
                batch: { select: { batch_name: true } },
                class_schedule: { select: { title: true, schedule_date: true } },
              },
            },
            leaves: {
              orderBy: { created_at: "desc" },
              take: 10,
            },
          },
        },
      },
    });

    return ok({
      parentId: ctx.profileIds.parentId,
      children: links.map((l) => ({
        relationship: l.relationship,
        ...l.student,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
