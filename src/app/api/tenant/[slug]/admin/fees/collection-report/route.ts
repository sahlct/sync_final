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
      requiredPermission: "admin.fee_collection.view",
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const txType = searchParams.get("transaction_type") ?? "";
    const method = searchParams.get("payment_method") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(txType ? { transaction_type: txType } : {}),
      ...(method ? { payment_method: method } : {}),
      ...(search
        ? {
            OR: [
              { receipt_no: { contains: search, mode: "insensitive" as const } },
              {
                student: {
                  std_name: { contains: search, mode: "insensitive" as const },
                },
              },
              {
                batch: {
                  batch_name: { contains: search, mode: "insensitive" as const },
                },
              },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.feeTransaction.count({ where }),
      prisma.feeTransaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: { payment_date: "desc" },
        include: {
          student: { select: { id: true, std_name: true, email: true } },
          batch: {
            select: {
              id: true,
              batch_name: true,
              course: { select: { id: true, course_name: true } },
            },
          },
        },
      }),
    ]);

    return ok(
      items,
      "Fee collection report fetched",
      buildPaginationMeta(page, limit, total)
    );
  } catch (err) {
    return handleApiError(err);
  }
}
