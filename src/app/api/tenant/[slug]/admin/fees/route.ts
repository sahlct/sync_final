import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { processGatewayTransaction } from "@/lib/payment-gateways";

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

    let studentScopeFilter: Record<string, unknown> = {};
    if (ctx.activePortal === "STUDENT" && ctx.profileIds.studentId) {
      studentScopeFilter = { id: ctx.profileIds.studentId };
    } else if (ctx.activePortal === "PARENT" && ctx.profileIds.parentId) {
      const links = await prisma.parentStudent.findMany({
        where: { parent_id: ctx.profileIds.parentId, status: 1 },
        select: { student_id: true },
      });
      studentScopeFilter = { id: { in: links.map((l) => l.student_id) } };
    }

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...studentScopeFilter,
      enrollments: { some: { status: 1 } },
      ...(search
        ? {
            OR: [
              { std_name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { contact_no: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, students] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        skip,
        take: limit,
        orderBy: { std_name: "asc" },
        include: {
          enrollments: {
            where: { status: 1 },
            include: {
              batch: {
                select: {
                  id: true,
                  batch_name: true,
                  allowed_payment_methods: true,
                  course: { select: { id: true, course_name: true } },
                },
              },
              fee_transactions: {
                where: { status: 1 },
                orderBy: { payment_date: "desc" },
              },
            },
          },
        },
      }),
    ]);

    const rows = students.map((s) => {
      const totalNet = s.enrollments.reduce(
        (acc, e) => acc + Number(e.net_amount),
        0
      );
      const totalPaid = s.enrollments.reduce(
        (acc, e) => acc + Number(e.paid_amount),
        0
      );
      return {
        id: s.id,
        std_name: s.std_name,
        email: s.email,
        contact_no: s.contact_no,
        std_photo: s.std_photo,
        total_net_amount: totalNet,
        total_paid_amount: totalPaid,
        total_pending_amount: Math.max(0, totalNet - totalPaid),
        enrollments: s.enrollments.map((e) => ({
          id: e.id,
          batch_id: e.batch_id,
          batch_name: e.batch.batch_name,
          course_name: e.batch.course.course_name,
          allowed_payment_methods: e.batch.allowed_payment_methods,
          fee_plan: e.fee_plan,
          total_amount: Number(e.total_amount),
          offer_amount: Number(e.offer_amount),
          net_amount: Number(e.net_amount),
          paid_amount: Number(e.paid_amount),
          pending_amount: Math.max(0, Number(e.net_amount) - Number(e.paid_amount)),
          transactions: e.fee_transactions,
        })),
      };
    });

    return ok(rows, "Fee entries fetched", buildPaginationMeta(page, limit, total));
  } catch (err) {
    return handleApiError(err);
  }
}

const feeActionSchema = z.object({
  enrollment_id: z.string().min(1),
  transaction_type: z.enum(["PAYMENT", "REFUND"]).default("PAYMENT"),
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  fee_plan: z.string().optional().default("single"),
  payment_method: z.string().default("cash"),
  gateway: z.string().optional().default("manual"),
  gateway_reference: z.string().optional().nullable(),
  refund_reason: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.fee_entry.create",
    });

    const body = await req.json();
    const parsed = feeActionSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const tenantId = ctx.tenant!.id;

    const enrollment = await prisma.batchEnrollment.findFirst({
      where: { id: d.enrollment_id, tenant_id: tenantId },
      include: {
        student: { select: { id: true, std_name: true } },
        batch: { select: { id: true, batch_name: true } },
      },
    });
    if (!enrollment) return fail("Batch enrollment not found", 404);

    if (d.transaction_type === "REFUND") {
      if (!d.refund_reason?.trim()) {
        return fail("Refund reason is required", 422);
      }
      if (d.amount > Number(enrollment.paid_amount)) {
        return fail("Refund amount cannot exceed total paid amount", 400);
      }
    }

    const gatewayRes = await processGatewayTransaction({
      gateway: d.gateway,
      paymentMethod: d.payment_method,
      amount: d.amount,
      currency: ctx.tenant!.currency,
      referenceHint: d.gateway_reference || undefined,
    });

    const receiptNo = `${d.transaction_type === "REFUND" ? "RFN" : "RCP"}-${Date.now()
      .toString()
      .slice(-6)}`;

    const result = await prisma.$transaction(async (tx) => {
      const feeTx = await tx.feeTransaction.create({
        data: {
          tenant_id: tenantId,
          student_id: enrollment.student_id,
          batch_id: enrollment.batch_id,
          enrollment_id: enrollment.id,
          transaction_type: d.transaction_type,
          amount: d.amount,
          fee_plan: d.fee_plan,
          payment_method: d.payment_method,
          gateway: gatewayRes.gateway,
          gateway_reference: gatewayRes.gatewayReference,
          receipt_no: receiptNo,
          payment_date: new Date(),
          refund_reason: d.refund_reason || null,
          notes: d.notes || null,
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      const currentPaid = Number(enrollment.paid_amount);
      const nextPaid =
        d.transaction_type === "PAYMENT"
          ? currentPaid + d.amount
          : Math.max(0, currentPaid - d.amount);

      await tx.batchEnrollment.update({
        where: { id: enrollment.id },
        data: {
          paid_amount: nextPaid,
          updated_by: ctx.user.id,
        },
      });

      await tx.dailyStatement.create({
        data: {
          tenant_id: tenantId,
          entry_date: new Date(),
          entry_type: d.transaction_type === "PAYMENT" ? "INCOME" : "EXPENSE",
          category:
            d.transaction_type === "PAYMENT" ? "FEE_COLLECTION" : "FEE_REFUND",
          title: `${
            d.transaction_type === "PAYMENT" ? "Fee Payment" : "Fee Refund"
          } - ${enrollment.student.std_name} (${enrollment.batch.batch_name})`,
          amount: d.amount,
          payment_method: d.payment_method,
          reference_id: feeTx.id,
          notes: d.refund_reason || d.notes || null,
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      return feeTx;
    });

    return ok(
      result,
      d.transaction_type === "PAYMENT"
        ? "Fee payment recorded successfully"
        : "Refund processed successfully",
      undefined,
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
