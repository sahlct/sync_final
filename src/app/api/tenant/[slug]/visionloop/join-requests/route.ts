import { prisma } from "@/lib/prisma";
import {
  buildPaginationMeta,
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
      allowedPortals: ["ADMIN", "COACH"],
    });

    const { searchParams } = new URL(req.url);
    const { page, limit, skip, search } = parseTableQuery(searchParams);
    const meetingId = searchParams.get("meeting_id") ?? "";
    const statusFilter = searchParams.get("request_status") ?? "";

    const where = {
      tenant_id: ctx.tenant!.id,
      status: 1,
      ...(meetingId ? { meeting_id: meetingId } : {}),
      ...(statusFilter ? { request_status: statusFilter } : {}),
      ...(search
        ? {
            OR: [
              {
                requester_name: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
              {
                requester_email: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
              {
                meeting: {
                  title: { contains: search, mode: "insensitive" as const },
                },
              },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.visionLoopJoinRequest.count({ where }),
      prisma.visionLoopJoinRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          meeting: {
            select: {
              id: true,
              title: true,
              short_code: true,
              room_code: true,
              meeting_status: true,
              batch: { select: { batch_name: true } },
            },
          },
        },
      }),
    ]);

    return ok(
      items,
      "VisionLoop join requests fetched",
      buildPaginationMeta(page, limit, total)
    );
  } catch (err) {
    return handleApiError(err);
  }
}
