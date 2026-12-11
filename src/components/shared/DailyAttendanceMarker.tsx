"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Save } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getTodayDateStringInTz } from "@/lib/timezone";

type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";

interface AttendanceClass {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  session_status: string;
  course: { id: string; course_name: string };
  coach: { id: string; coach_name: string } | null;
  batch: {
    id: string;
    batch_name: string;
    enrollments: Array<{
      student: { id: string; std_name: string; email: string };
    }>;
  };
  attendances: Array<{
    student_id: string;
    attendance_status: AttendanceStatus;
    remarks: string | null;
  }>;
}

export function DailyAttendanceMarker({
  title = "Daily Class Attendance",
  description = "Select course, batch, and date to mark class-wise student attendance.",
}: {
  title?: string;
  description?: string;
}) {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [courseId, setCourseId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [dateStr, setDateStr] = useState(() => getTodayDateStringInTz(tz));
  const [edits, setEdits] = useState<
    Record<string, Record<string, { status: AttendanceStatus; remarks: string }>>
  >({});

  const { data: coursesRes } = useQuery({
    queryKey: ["att", tenant, "courses"],
    queryFn: () =>
      apiRequest<Array<{ id: string; course_name: string }>>(
        `/api/tenant/${tenant}/admin/courses?limit=100`
      ),
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["att", tenant, "batches", courseId],
    queryFn: () => {
      const qs = buildQueryString({ limit: 100, course_id: courseId });
      return apiRequest<Array<{ id: string; batch_name: string }>>(
        `/api/tenant/${tenant}/admin/batches${qs}`
      );
    },
  });

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "daily-attendance", { courseId, batchId, dateStr }],
    queryFn: () => {
      const qs = buildQueryString({
        course_id: courseId,
        batch_id: batchId,
        date: dateStr,
      });
      return apiRequest<{ date: string; classes: AttendanceClass[] }>(
        `/api/tenant/${tenant}/admin/attendance${qs}`
      );
    },
  });

  const resolveStudentEntry = (cls: AttendanceClass, studentId: string) => {
    const edited = edits[cls.id]?.[studentId];
    if (edited) return edited;
    const saved = cls.attendances.find((a) => a.student_id === studentId);
    return {
      status: saved?.attendance_status ?? ("PRESENT" as AttendanceStatus),
      remarks: saved?.remarks ?? "",
    };
  };

  const saveMutation = useMutation({
    mutationFn: (cls: AttendanceClass) => {
      const records = cls.batch.enrollments.map((enr) => {
        const val = resolveStudentEntry(cls, enr.student.id);
        return {
          student_id: enr.student.id,
          attendance_status: val.status,
          remarks: val.remarks || null,
        };
      });
      return apiRequest(`/api/tenant/${tenant}/admin/attendance`, {
        method: "POST",
        body: JSON.stringify({ class_schedule_id: cls.id, records }),
      });
    },
    onSuccess: async (res) => {
      toast({ title: "Attendance saved", description: res.message, variant: "success" });
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "daily-attendance"],
      });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not save attendance",
        variant: "error",
      });
    },
  });

  const classes = data?.data?.classes ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description} />

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <select
          value={courseId}
          onChange={(e) => {
            setCourseId(e.target.value);
            setBatchId("");
          }}
          className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
        >
          <option value="">All Courses</option>
          {(coursesRes?.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.course_name}
            </option>
          ))}
        </select>

        <select
          value={batchId}
          onChange={(e) => setBatchId(e.target.value)}
          className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
        >
          <option value="">All Batches</option>
          {(batchesRes?.data ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.batch_name}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateStr}
          onChange={(e) => setDateStr(e.target.value)}
          className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
        />
      </div>

      {isLoading ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
        </div>
      ) : classes.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No scheduled classes found for {dateStr}. Create or generate class schedules first.
        </div>
      ) : (
        <div className="space-y-5">
          {classes.map((cls) => (
            <div
              key={cls.id}
              className="rounded-2xl border border-border bg-card p-5 shadow-xs"
            >
              <div className="mb-4 flex flex-col justify-between gap-3 border-b border-border pb-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold">{cls.title}</h2>
                    <StatusBadge value={cls.session_status} />
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {cls.course.course_name} • {cls.batch.batch_name} •{" "}
                    {cls.start_time}–{cls.end_time}
                    {cls.coach ? ` • Coach: ${cls.coach.coach_name}` : ""}
                  </p>
                </div>
                {cls.batch.enrollments.length > 0 && (
                  <button
                    type="button"
                    disabled={saveMutation.isPending}
                    onClick={() => saveMutation.mutate(cls)}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Class Attendance
                  </button>
                )}
              </div>

              {cls.batch.enrollments.length === 0 ? (
                <p className="py-4 text-xs text-muted-foreground">
                  No active students enrolled in this batch.
                </p>
              ) : (
                <div className="space-y-2">
                  {cls.batch.enrollments.map((enr, idx) => {
                    const st = enr.student;
                    const current = resolveStudentEntry(cls, st.id);

                    return (
                      <div
                        key={st.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-3 sm:flex-row sm:items-center"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-xs text-muted-foreground">
                            {idx + 1}.
                          </span>
                          <div>
                            <p className="text-sm font-semibold">{st.std_name}</p>
                            <p className="text-xs text-muted-foreground">{st.email}</p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {(["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const).map(
                            (opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setEdits((prev) => ({
                                    ...prev,
                                    [cls.id]: {
                                      ...prev[cls.id],
                                      [st.id]: { ...current, status: opt },
                                    },
                                  }))
                                }
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                                  current.status === opt
                                    ? opt === "PRESENT"
                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                      : opt === "ABSENT"
                                      ? "border-rose-600 bg-rose-600 text-white"
                                      : "border-amber-600 bg-amber-600 text-white"
                                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                {current.status === opt && (
                                  <Check className="h-3 w-3" />
                                )}
                                {opt}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
