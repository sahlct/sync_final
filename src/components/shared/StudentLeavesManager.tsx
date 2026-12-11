"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatTenantDateOnly } from "@/lib/timezone";

interface LeaveRow {
  id: string;
  from_date: string;
  to_date: string;
  reason: string;
  leave_status: string;
  admin_remarks: string | null;
  student: { id: string; std_name: string; email: string };
  course: { id: string; course_name: string } | null;
  batch: { id: string; batch_name: string } | null;
}

export function StudentLeavesManager({
  title = "Student Leave Management",
  description = "Review and approve or reject student leave requests filtered by course and batch.",
}: {
  title?: string;
  description?: string;
}) {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const { data: coursesRes } = useQuery({
    queryKey: ["leaves", tenant, "courses"],
    queryFn: () =>
      apiRequest<Array<{ id: string; course_name: string }>>(
        `/api/tenant/${tenant}/admin/courses?limit=100`
      ),
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["leaves", tenant, "batches", courseFilter],
    queryFn: () => {
      const qs = buildQueryString({ limit: 100, course_id: courseFilter });
      return apiRequest<Array<{ id: string; batch_name: string }>>(
        `/api/tenant/${tenant}/admin/batches${qs}`
      );
    },
  });

  const { data, isLoading } = useQuery({
    queryKey: [
      "admin",
      tenant,
      "leaves",
      { page, limit, search, courseFilter, batchFilter, statusFilter },
    ],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        course_id: courseFilter,
        batch_id: batchFilter,
        leave_status: statusFilter,
      });
      return apiRequest<LeaveRow[]>(`/api/tenant/${tenant}/admin/leaves${qs}`);
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (params: { id: string; leave_status: "APPROVED" | "REJECTED" }) =>
      apiRequest(`/api/tenant/${tenant}/admin/leaves/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({ leave_status: params.leave_status }),
      }),
    onSuccess: async (res) => {
      toast({ title: "Leave updated", description: res.message, variant: "success" });
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "leaves"] });
    },
    onError: (err) => {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : "Could not update leave",
        variant: "error",
      });
    },
  });

  const columns: DataTableColumn<LeaveRow>[] = [
    {
      key: "student",
      header: "Student",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.student.std_name}</p>
          <p className="text-xs text-muted-foreground">{r.student.email}</p>
        </div>
      ),
    },
    {
      key: "course_batch",
      header: "Course & Batch",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.course?.course_name ?? "-"}</p>
          <p className="text-muted-foreground">{r.batch?.batch_name ?? "-"}</p>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Leave Period",
      render: (r) => (
        <span className="text-xs">
          {formatTenantDateOnly(r.from_date, tz)} →{" "}
          {formatTenantDateOnly(r.to_date, tz)}
        </span>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      render: (r) => <p className="max-w-xs text-xs">{r.reason}</p>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.leave_status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) =>
        r.leave_status === "PENDING" ? (
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() =>
                reviewMutation.mutate({ id: r.id, leave_status: "APPROVED" })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </button>
            <button
              type="button"
              onClick={() =>
                reviewMutation.mutate({ id: r.id, leave_status: "REJECTED" })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <X className="h-3.5 w-3.5" /> Reject
            </button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Reviewed</span>
        ),
    },
  ];

  return (
    <div>
      <PageHeader title={title} description={description} />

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
        filters={
          <div className="flex flex-wrap gap-2">
            <select
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setBatchFilter("");
                setPage(1);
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
              value={batchFilter}
              onChange={(e) => {
                setBatchFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Batches</option>
              {(batchesRes?.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Leave Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        }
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
