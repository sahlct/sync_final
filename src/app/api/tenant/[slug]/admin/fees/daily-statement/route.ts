import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
  fail,
  ok,
  parseTableQuery,
} from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { getTenantDayBounds } from "@/lib/timezone";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await requireAuth(req, {
      tenantSlug: slug,
      allowedPortals: ["ADMIN"],
      requiredPermission: "admin.daily_statement.view",
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const entryType = searchParams.get("entry_type") ?? "";
    const category = searchParams.get("category") ?? "";
    const startDate = searchParams.get("start_date") ?? "";
    const endDate = searchParams.get("end_date") ?? "";
    const tz = ctx.tenant!.timezone;

    const dateBounds: { gte?: Date; lte?: Date } = {};
    if (startDate) dateBounds.gte = getTenantDayBounds(startDate, tz).startUtc;
    if (endDate) dateBounds.lte = getTenantDayBounds(endDate, tz).endUtc;

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(entryType ? { entry_type: entryType } : {}),
      ...(category ? { category } : {}),
      ...(startDate || endDate ? { entry_date: dateBounds } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" as const } },
              { category: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [total, items, incomeAgg, expenseAgg] = await Promise.all([
      prisma.dailyStatement.count({ where }),
      prisma.dailyStatement.findMany({
        where,
        skip,
        take: limit,
        orderBy: { entry_date: "desc" },
      }),
      prisma.dailyStatement.aggregate({
        where: { ...where, entry_type: "INCOME" },
        _sum: { amount: true },
      }),
      prisma.dailyStatement.aggregate({
        where: { ...where, entry_type: "EXPENSE" },
        _sum: { amount: true },
      }),
    ]);

    const totalIncome = Number(incomeAgg._sum.amount ?? 0);
    const totalExpense = Number(expenseAgg._sum.amount ?? 0);

    return ok(
      {
        entries: items,
        summary: {
          totalIncome,
          totalExpense,
          netBalance: totalIncome - totalExpense,
        },
      },
      "Daily statement fetched",
      buildPaginationMeta(page, limit, total)
    );
  } catch (err) {
    return handleApiError(err);
  }
}

const createStatementSchema = z.object({
  entry_date: z.string().optional(),
  entry_type: z.enum(["INCOME", "EXPENSE"]),
  category: z.string().min(2),
  title: z.string().min(2),
  amount: z.coerce.number().positive(),
  payment_method: z.string().default("cash"),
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
      requiredPermission: "admin.daily_statement.create",
    });

    const body = await req.json();
    const parsed = createStatementSchema.safeParse(body);
    if (!parsed.success) return fail("Validation error", 422, parsed.error.flatten());

    const d = parsed.data;
    const entry = await prisma.dailyStatement.create({
      data: {
        tenant_id: ctx.tenant!.id,
        entry_date: d.entry_date ? new Date(d.entry_date) : new Date(),
        entry_type: d.entry_type,
        category: d.category,
        title: d.title.trim(),
        amount: d.amount,
        payment_method: d.payment_method,
        notes: d.notes || null,
        status: 1,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
    });

    return ok(entry, "Statement entry added", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
