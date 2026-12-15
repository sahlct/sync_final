import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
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
      requiredPermission: "admin.coach_payment.view",
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const coachId = searchParams.get("coach_id") ?? "";
    const paymentStatus = searchParams.get("payment_status") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(coachId ? { coach_id: coachId } : {}),
      ...(paymentStatus ? { payment_status: paymentStatus } : {}),
      ...(search
        ? {
            coach: {
              coach_name: { contains: search, mode: "insensitive" as const },
            },
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.coachPayment.count({ where }),
      prisma.coachPayment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          coach: {
            select: {
              id: true,
              coach_name: true,
              email: true,
              coach_photo: true,
              salary_mode: true,
              salary_amount: true,
            },
          },
          batch: { select: { id: true, batch_name: true } },
          class_schedule: {
            select: { id: true, title: true, schedule_date: true, session_status: true },
          },
        },
      }),
    ]);

    return ok(items, "Coach payments fetched", buildPaginationMeta(page, limit, total));
  } catch (err) {
    return handleApiError(err);
  }
}

const payCoachSchema = z.object({
  payment_id: z.string().min(1),
  pay_amount: z.coerce.number().positive("Payment amount must be greater than 0"),
  payment_method: z.string().default("cash"),
  reference_no: z.string().optional().nullable(),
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
      requiredPermission: "admin.coach_payment.create",
    });

    const body = await req.json();
    const parsed = payCoachSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const { payment_id, pay_amount, payment_method, reference_no, notes } =
      parsed.data;
    const tenantId = ctx.tenant!.id;

    const record = await prisma.coachPayment.findFirst({
      where: { id: payment_id, tenant_id: tenantId },
      include: { coach: { select: { coach_name: true } } },
    });
    if (!record) return fail("Coach payment record not found", 404);

    const nextPaid = Number(record.paid_amount) + pay_amount;
    const totalAmt = Number(record.amount);
    const nextStatus =
      nextPaid >= totalAmt ? "PAID" : nextPaid > 0 ? "PARTIAL" : "PENDING";

    const updated = await prisma.$transaction(async (tx) => {
      const cp = await tx.coachPayment.update({
        where: { id: payment_id },
        data: {
          paid_amount: nextPaid,
          payment_status: nextStatus,
          paid_at: new Date(),
          payment_method,
          reference_no: reference_no || null,
          notes: notes || record.notes,
          updated_by: ctx.user.id,
        },
      });

      await tx.dailyStatement.create({
        data: {
          tenant_id: tenantId,
          entry_date: new Date(),
          entry_type: "EXPENSE",
          category: "COACH_PAYOUT",
          title: `Coach Payout - ${record.coach.coach_name}`,
          amount: pay_amount,
          payment_method,
          reference_id: cp.id,
          notes: notes || `Reference: ${reference_no ?? "Manual"}`,
          status: 1,
          created_by: ctx.user.id,
          updated_by: ctx.user.id,
        },
      });

      return cp;
    });

    return ok(updated, "Coach payment recorded");
  } catch (err) {
    return handleApiError(err);
  }
}
