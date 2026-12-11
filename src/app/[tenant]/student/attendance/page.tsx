"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsCard } from "@/components/ui/StatsCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatTenantDateOnly } from "@/lib/timezone";

interface StudentAttendanceResponse {
  summary: {
    total: number;
    present: number;
    absent: number;
    percentage: number;
  };
  records: Array<{
    id: string;
    attendance_status: string;
    remarks: string | null;
    batch: { batch_name: string; course: { course_name: string } };
    class_schedule: {
      title: string;
      schedule_date: string;
      start_time: string;
      end_time: string;
    };
  }>;
}

export default function StudentMyAttendancePage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";

  const { data } = useQuery({
    queryKey: ["student", tenant, "my-attendance"],
    queryFn: async () => {
      const res = await apiRequest<StudentAttendanceResponse>(
        `/api/tenant/${tenant}/student/attendance`
      );
      return res.data;
    },
  });

  const sum = data?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Attendance"
        description="Your class-by-class attendance log and overall percentage."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatsCard title="Total Classes" value={sum?.total ?? 0} accent="indigo" />
        <StatsCard title="Present" value={sum?.present ?? 0} accent="emerald" />
        <StatsCard title="Absent" value={sum?.absent ?? 0} accent="rose" />
        <StatsCard
          title="Attendance %"
          value={`${sum?.percentage ?? 0}%`}
          accent="emerald"
        />
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-3 text-base font-bold">Attendance Records</h2>
        <div className="space-y-2">
          {(data?.records ?? []).map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
            >
              <div>
                <p className="font-semibold">{r.class_schedule.title}</p>
                <p className="text-muted-foreground">
                  {r.batch.course.course_name} • {r.batch.batch_name} •{" "}
                  {formatTenantDateOnly(r.class_schedule.schedule_date, tz)} (
                  {r.class_schedule.start_time})
                </p>
              </div>
              <StatusBadge value={r.attendance_status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
