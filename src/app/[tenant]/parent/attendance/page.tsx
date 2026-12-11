"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatTenantDateOnly } from "@/lib/timezone";
import type { ParentChildData } from "../dashboard/page";

export default function ParentChildrenAttendancePage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";

  const { data } = useQuery({
    queryKey: ["parent", tenant, "children"],
    queryFn: async () => {
      const res = await apiRequest<{ children: ParentChildData[] }>(
        `/api/tenant/${tenant}/parent/children`
      );
      return res.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Children Attendance"
        description="Track daily class attendance across your linked children."
      />
      {(data?.children ?? []).map((child) => (
        <div key={child.id} className="rounded-2xl border border-border bg-card p-5">
          <h2 className="mb-3 text-base font-bold">{child.std_name}</h2>
          <div className="space-y-2">
            {child.attendances.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
              >
                <div>
                  <p className="font-semibold">{a.class_schedule.title}</p>
                  <p className="text-muted-foreground">
                    {a.batch.batch_name} •{" "}
                    {formatTenantDateOnly(a.class_schedule.schedule_date, tz)}
                  </p>
                </div>
                <StatusBadge value={a.attendance_status} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
