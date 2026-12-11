"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface CoachDashboardBatches {
  batches: Array<{
    id: string;
    batch_name: string;
    batch_type: string;
    skill_level: string | null;
    age_group: string | null;
    course: { course_name: string; category: string };
    venue: { venue_name: string } | null;
    _count: { enrollments: number };
  }>;
}

export default function CoachBatchesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { data } = useQuery({
    queryKey: ["coach", tenant, "dashboard"],
    queryFn: async () => {
      const res = await apiRequest<CoachDashboardBatches>(
        `/api/tenant/${tenant}/coach/dashboard`
      );
      return res.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Assigned Batches"
        description="Batches where you are assigned as an instructor."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(data?.batches ?? []).map((b) => (
          <div
            key={b.id}
            className="rounded-2xl border border-border bg-card p-5 shadow-xs"
          >
            <div className="flex items-start justify-between">
              <h3 className="font-bold">{b.batch_name}</h3>
              <StatusBadge value={b.batch_type} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {b.course.course_name} ({b.course.category})
            </p>
            <div className="mt-4 space-y-1 text-xs text-muted-foreground">
              <p>Venue: {b.venue?.venue_name ?? "TBD"}</p>
              <p>Skill Level: {b.skill_level ?? "-"}</p>
              <p>Enrolled Athletes: {b._count.enrollments}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
