"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatTenantDateOnly } from "@/lib/timezone";

interface LeaveRow {
  id: string;
  from_date: string;
  to_date: string;
  reason: string;
  leave_status: string;
  admin_remarks: string | null;
  course: { course_name: string } | null;
  batch: { batch_name: string } | null;
}

export default function StudentMyLeavesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    batch_id: "",
    from_date: "",
    to_date: "",
    reason: "",
  });

  const { data: dashRes } = useQuery({
    queryKey: ["student", tenant, "dashboard"],
    queryFn: async () => {
      const res = await apiRequest<{
        enrollments: Array<{
          batch_id: string;
          batch: { id: string; batch_name: string };
        }>;
      }>(`/api/tenant/${tenant}/student/dashboard`);
      return res.data;
    },
  });

  const { data, isLoading } = useQuery({
    queryKey: ["student", tenant, "my-leaves", { page, limit }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit });
      return apiRequest<LeaveRow[]>(`/api/tenant/${tenant}/admin/leaves${qs}`);
    },
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/admin/leaves`, {
        method: "POST",
        body: JSON.stringify(form),
      }),
    onSuccess: async (res) => {
      toast({ title: "Leave submitted", description: res.message, variant: "success" });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["student", tenant, "my-leaves"] });
    },
    onError: (err) => {
      toast({
        title: "Failed",
        description: err instanceof Error ? err.message : "Could not submit leave",
        variant: "error",
      });
    },
  });

  const columns: DataTableColumn<LeaveRow>[] = [
    {
      key: "batch",
      header: "Course & Batch",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{r.course?.course_name ?? "General"}</p>
          <p className="text-muted-foreground">{r.batch?.batch_name ?? "-"}</p>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Dates",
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
      render: (r) => <span className="text-xs">{r.reason}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.leave_status} />,
    },
  ];

  return (
    <div>
      <PageHeader
        title="My Leaves"
        description="Apply for class leave and track approval status."
      />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        actions={
          <button
            type="button"
            onClick={() => {
              setForm({
                batch_id: dashRes?.enrollments?.[0]?.batch.id ?? "",
                from_date: "",
                to_date: "",
                reason: "",
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Apply Leave
          </button>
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

      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        mode="create"
        title="Apply for Leave"
        onSubmit={(e) => {
          e.preventDefault();
          applyMutation.mutate();
        }}
        isSubmitting={applyMutation.isPending}
        submitLabel="Submit Leave"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Batch</Label>
            <AppSelect
              value={form.batch_id}
              onValueChange={(val) => setForm((f) => ({ ...f, batch_id: val }))}
              options={[
                { value: "", label: "All Batches" },
                ...(dashRes?.enrollments ?? []).map((en) => ({
                  value: en.batch.id,
                  label: en.batch.batch_name,
                })),
              ]}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>From Date *</Label>
              <Input
                type="date"
                required
                value={form.from_date}
                onChange={(e) =>
                  setForm((f) => ({ ...f, from_date: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>To Date *</Label>
              <Input
                type="date"
                required
                value={form.to_date}
                onChange={(e) => setForm((f) => ({ ...f, to_date: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Reason *</Label>
            <Textarea
              required
              rows={3}
              value={form.reason}
              onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
            />
          </div>
        </div>
      </FormModal>
    </div>
  );
}
