"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/button";
import { formatTenantDateOnly } from "@/lib/timezone";

interface CoachScheduleRow {
  id: string;
  title: string;
  schedule_date: string;
  start_time: string;
  end_time: string;
  session_status: string;
  course: { course_name: string };
  batch: { batch_name: string };
  syllabus: { title: string } | null;
  venue: { venue_name: string } | null;
}

export default function CoachClassesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["coach", tenant, "classes", { page, limit, search }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search });
      return apiRequest<CoachScheduleRow[]>(
        `/api/tenant/${tenant}/admin/schedules${qs}`
      );
    },
  });

  const completeMutation = useMutation({
    mutationFn: (schedule_id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/batches/timetable-report`, {
        method: "PATCH",
        body: JSON.stringify({ schedule_id, session_status: "COMPLETED" }),
      }),
    onSuccess: async (res) => {
      toast({ title: "Class completed", description: res.message, variant: "success" });
      await queryClient.invalidateQueries({ queryKey: ["coach", tenant, "classes"] });
    },
  });

  const columns: DataTableColumn<CoachScheduleRow>[] = [
    {
      key: "date",
      header: "Date & Time",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{formatTenantDateOnly(r.schedule_date, tz)}</p>
          <p className="font-mono text-muted-foreground">
            {r.start_time} – {r.end_time}
          </p>
        </div>
      ),
    },
    {
      key: "class",
      header: "Session & Syllabus",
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
      key: "venue",
      header: "Venue",
      render: (r) => <span className="text-xs">{r.venue?.venue_name ?? "-"}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.session_status} />,
    },
    {
      key: "actions",
      header: "Action",
      className: "text-right",
      render: (r) =>
        r.session_status !== "COMPLETED" ? (
          <Button
            type="button"
            size="sm"
            disabled={completeMutation.isPending && completeMutation.variables === r.id}
            onClick={() => completeMutation.mutate(r.id)}
            className="h-8 cursor-pointer bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Mark Completed
          </Button>
        ) : (
          <span className="text-xs font-medium text-muted-foreground">Completed</span>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="My Classes & Timetable"
        description="Inspect your assigned sessions and mark classes completed after training."
      />
      <DataTable
        columns={columns}
        data={data?.data ?? []}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        page={page}
        limit={limit}
        total={data?.meta?.total ?? 0}
        totalPages={data?.meta?.totalPages ?? 1}
        onPageChange={setPage}
        onLimitChange={(n) => {
          setLimit(n);
          setPage(1);
        }}
      />
    </div>
  );
}
