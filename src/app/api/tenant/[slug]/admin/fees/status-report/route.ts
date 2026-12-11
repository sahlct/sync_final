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
      requiredPermission: "admin.fee_status.view",
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const courseId = searchParams.get("course_id") ?? "";
    const batchId = searchParams.get("batch_id") ?? "";
    const feeStatus = searchParams.get("fee_status") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(batchId ? { batch_id: batchId } : {}),
      ...(courseId ? { batch: { course_id: courseId } } : {}),
      ...(search
        ? {
            student: {
              std_name: { contains: search, mode: "insensitive" as const },
            },
          }
        : {}),
    };

    const enrollments = await prisma.batchEnrollment.findMany({
      where,
      orderBy: { enrolled_at: "desc" },
      include: {
        student: { select: { id: true, std_name: true, email: true, contact_no: true } },
        batch: {
          select: {
            id: true,
            batch_name: true,
            course: { select: { id: true, course_name: true } },
          },
        },
        fee_transactions: {
          where: { transaction_type: "PAYMENT", status: 1 },
          orderBy: { payment_date: "desc" },
          take: 1,
          select: { payment_date: true },
        },
      },
    });

    const mapped = enrollments
      .map((e) => {
        const total = Number(e.total_amount);
        const offer = Number(e.offer_amount);
        const net = Number(e.net_amount);
        const paid = Number(e.paid_amount);
        const pending = Math.max(0, net - paid);
        const derivedStatus =
          pending === 0 && net > 0
            ? "COMPLETED"
            : paid > 0
            ? "PARTIAL"
            : "PENDING";

        return {
          id: e.id,
          student_id: e.student_id,
          std_name: e.student.std_name,
          email: e.student.email,
          contact_no: e.student.contact_no,
          course_name: e.batch.course.course_name,
          batch_name: e.batch.batch_name,
          total_amount: total,
          offer_amount: offer,
          net_amount: net,
          paid_amount: paid,
          pending_amount: pending,
          fee_status: derivedStatus,
          last_paid_date: e.fee_transactions[0]?.payment_date ?? null,
        };
      })
      .filter((r) => (!feeStatus ? true : r.fee_status === feeStatus));

    const total = mapped.length;
    const paged = mapped.slice(skip, skip + limit);

    return ok(
      paged,
      "Fee status report fetched",
      buildPaginationMeta(page, limit, total)
    );
  } catch (err) {
    return handleApiError(err);
  }
}
