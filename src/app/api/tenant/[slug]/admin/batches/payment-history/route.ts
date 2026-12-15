import { prisma } from "@/lib/prisma";
import { buildPaginationMeta, ok, parseTableQuery } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.coach_payment_history.view",
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(search
        ? {
            OR: [
              { coach_name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, coaches] = await Promise.all([
      prisma.coach.count({ where }),
      prisma.coach.findMany({
        where,
        skip,
        take: limit,
        orderBy: { coach_name: "asc" },
        include: {
          payments: {
            where: { status: 1 },
            select: { classes_count: true, amount: true, paid_amount: true },
          },
          class_schedules: {
            where: { session_status: "COMPLETED", status: 1 },
            select: { id: true },
          },
        },
      }),
    ]);

    const summary = coaches.map((c) => {
      const totalAmount = c.payments.reduce((acc, p) => acc + Number(p.amount), 0);
      const totalPaid = c.payments.reduce((acc, p) => acc + Number(p.paid_amount), 0);
      const totalNotPaid = Math.max(0, totalAmount - totalPaid);
      return {
        id: c.id,
        coach_name: c.coach_name,
        coach_photo: c.coach_photo,
        email: c.email,
        contact_no: c.contact_no,
        salary_mode: c.salary_mode,
        salary_amount: Number(c.salary_amount),
        total_class: c.class_schedules.length,
        total_amount: totalAmount,
        total_paid: totalPaid,
        total_not_paid: totalNotPaid,
      };
    });

    return ok(
      summary,
      "Coach payment history fetched",
      buildPaginationMeta(page, limit, total)
    );
  } catch (err) {
    return handleApiError(err);
  }
}
