"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getTodayDateStringInTz } from "@/lib/timezone";

interface TimetableItem {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  duration: number;
  session_status: "PENDING" | "COMPLETED" | "CANCELLED";
  batch: { id: string; batch_name: string; batch_type: string };
  course: { id: string; course_name: string };
  syllabus: { id: string; title: string } | null;
  coach: { id: string; coach_name: string } | null;
  venue: { id: string; venue_name: string } | null;
}

export default function TimetableReportPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [selectedDate, setSelectedDate] = useState(() =>
    getTodayDateStringInTz(tz)
  );
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "timetable-report", selectedDate, statusFilter],
    queryFn: () => {
      const qs = buildQueryString({
        date: selectedDate,
        session_status: statusFilter,
      });
      return apiRequest<{ date: string; schedules: TimetableItem[] }>(
        `/api/tenant/${tenant}/admin/batches/timetable-report${qs}`
      );
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (params: {
      schedule_id: string;
      session_status: "COMPLETED" | "PENDING" | "CANCELLED";
    }) =>
      apiRequest(`/api/tenant/${tenant}/admin/batches/timetable-report`, {
        method: "PATCH",
        body: JSON.stringify(params),
      }),
    onSuccess: async (res) => {
      toast({ title: "Status updated", description: res.message, variant: "success" });
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "timetable-report"],
      });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not update status",
        variant: "error",
      });
    },
  });

  const rows = data?.data?.schedules ?? [];
  const paged = rows.slice((page - 1) * limit, page * limit);

  const columns: DataTableColumn<TimetableItem>[] = [
    {
      key: "time",
      header: "Timing",
      render: (r) => (
        <span className="font-mono text-xs font-semibold">
          {r.start_time} – {r.end_time} ({r.duration}m)
        </span>
      ),
    },
    {
      key: "class",
      header: "Class & Syllabus",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.title}</p>
          <p className="text-xs text-muted-foreground">
            {r.course.course_name} • {r.batch.batch_name}
          </p>
        </div>
      ),
    },
    {
      key: "coach",
      header: "Coach & Venue",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.coach?.coach_name ?? "Unassigned"}</p>
          <p className="text-muted-foreground">{r.venue?.venue_name ?? "-"}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.session_status} />,
    },
    {
      key: "actions",
      header: "Mark Status",
      className: "text-right",
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          {r.session_status !== "COMPLETED" && (
            <button
              type="button"
              onClick={() =>
                toggleMutation.mutate({
                  schedule_id: r.id,
                  session_status: "COMPLETED",
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Complete
            </button>
          )}
          {r.session_status !== "PENDING" && (
            <button
              type="button"
              onClick={() =>
                toggleMutation.mutate({
                  schedule_id: r.id,
                  session_status: "PENDING",
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500/12 px-2.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
            >
              <Clock className="h-3.5 w-3.5" /> Pending
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Timetable Report"
        description={`Select any day (${tz}) to inspect scheduled classes and mark completed classes (auto-accrues coach payouts).`}
      />

      <DataTable
        columns={columns}
        data={paged}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        }
        page={page}
        limit={limit}
        total={rows.length}
        totalPages={Math.max(1, Math.ceil(rows.length / limit))}
        onPageChange={setPage}
        onLimitChange={(n) => {
          setLimit(n);
          setPage(1);
        }}
      />
    </div>
  );
}
