"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatTenantDateTime } from "@/lib/timezone";

interface NotificationDetail {
  id: string;
  title: string;
  message: string;
  target_scope: string;
  target_roles: string[];
  priority: string;
  created_at: string;
  sender: { full_name: string; email: string };
  course: { course_name: string } | null;
  batch: { batch_name: string } | null;
  recipients: Array<{
    is_read: boolean;
    read_at: string | null;
    user: { full_name: string; email: string };
  }>;
}

export function NotificationDetailView() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const portalLower = session?.activePortal.toLowerCase() ?? "admin";

  const { data, isLoading } = useQuery({
    queryKey: ["notification-detail", tenant, id],
    queryFn: async () => {
      const res = await apiRequest<NotificationDetail>(
        `/api/tenant/${tenant}/notifications/${id}`
      );
      return res.data;
    },
  });

  if (isLoading || !data) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={data.title}
        description={`From ${data.sender.full_name} • ${formatTenantDateTime(
          data.created_at,
          tz
        )}`}
        backHref={`/${tenant}/${portalLower}/notifications`}
        actions={<StatusBadge value={data.priority} />}
      />

      <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-lg bg-muted px-2.5 py-1 font-medium">
            Scope: {data.target_scope}
          </span>
          {data.course && (
            <span className="rounded-lg bg-muted px-2.5 py-1 font-medium">
              Course: {data.course.course_name}
            </span>
          )}
          {data.batch && (
            <span className="rounded-lg bg-muted px-2.5 py-1 font-medium">
              Batch: {data.batch.batch_name}
            </span>
          )}
        </div>

        <div className="rounded-xl border border-border bg-background p-4 text-sm leading-relaxed whitespace-pre-wrap">
          {data.message}
        </div>

        {session?.activePortal === "ADMIN" && (
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase text-muted-foreground">
              Recipients ({data.recipients.length})
            </h3>
            <div className="max-h-60 space-y-1.5 overflow-y-auto">
              {data.recipients.map((r, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2 text-xs"
                >
                  <span>
                    {r.user.full_name} ({r.user.email})
                  </span>
                  <span className={r.is_read ? "text-emerald-600" : "text-muted-foreground"}>
                    {r.is_read ? "Read" : "Unread"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
