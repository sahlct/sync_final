"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatTenantDateOnly } from "@/lib/timezone";

interface StudentClassesResponse {
  upcomingClasses: Array<{
    id: string;
    title: string;
    schedule_date: string;
    start_time: string;
    end_time: string;
    session_status: string;
    batch: { batch_name: string };
    course: { course_name: string };
    syllabus: { title: string } | null;
    coach: { coach_name: string } | null;
    venue: { venue_name: string } | null;
  }>;
}

export default function StudentMyClassesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";

  const { data } = useQuery({
    queryKey: ["student", tenant, "dashboard"],
    queryFn: async () => {
      const res = await apiRequest<StudentClassesResponse>(
        `/api/tenant/${tenant}/student/dashboard`
      );
      return res.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Classes"
        description="Your scheduled training classes, coaches, syllabus topics, and venues."
      />

      <div className="space-y-3">
        {(data?.upcomingClasses ?? []).map((cls) => (
          <div
            key={cls.id}
            className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center"
          >
            <div>
              <p className="text-sm font-bold">{cls.title}</p>
              <p className="text-xs text-muted-foreground">
                {cls.course.course_name} • {cls.batch.batch_name}
                {cls.syllabus ? ` • Topic: ${cls.syllabus.title}` : ""}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatTenantDateOnly(cls.schedule_date, tz)} • {cls.start_time}–
                {cls.end_time}
                {cls.coach ? ` • Coach: ${cls.coach.coach_name}` : ""}
                {cls.venue ? ` • Venue: ${cls.venue.venue_name}` : ""}
              </p>
            </div>
            <StatusBadge value={cls.session_status} />
          </div>
        ))}
        {(data?.upcomingClasses ?? []).length === 0 && (
          <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            No classes scheduled for your enrolled batches yet.
          </div>
        )}
      </div>
    </div>
  );
}
