"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { formatMoney } from "@/lib/timezone";

interface RegistrationRow {
  id: string;
  course_id: string;
  preferred_batch_id: string | null;
  preferred_batch_type: string;
  selected_plan: string;
  selected_payment_method: string;
  quoted_amount: string;
  approval_status: string;
  notes: string | null;
  student: { id: string; std_name: string; email: string; contact_no: string };
  course: { id: string; course_name: string; category: string };
  preferred_batch: { id: string; batch_name: string } | null;
  assigned_batch: { id: string; batch_name: string } | null;
}

export default function RegistrationsPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("PENDING");

  const [approveTarget, setApproveTarget] = useState<RegistrationRow | null>(null);
  const [assignedBatchId, setAssignedBatchId] = useState("");
  const [customAmount, setCustomAmount] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "registrations", { page, limit, search, statusFilter }],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        approval_status: statusFilter,
      });
      return apiRequest<RegistrationRow[]>(
        `/api/tenant/${tenant}/admin/registrations${qs}`
      );
    },
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["admin", tenant, "reg-batches", approveTarget?.course_id],
    enabled: !!approveTarget?.course_id,
    queryFn: () =>
      apiRequest<Array<{ id: string; batch_name: string; batch_type: string; overall_price: string }>>(
        `/api/tenant/${tenant}/admin/batches?course_id=${approveTarget!.course_id}&limit=100`
      ),
  });

  const reviewMutation = useMutation({
    mutationFn: (params: {
      id: string;
      action: "APPROVE" | "REJECT";
      assigned_batch_id?: string;
      custom_amount?: number;
    }) =>
      apiRequest(`/api/tenant/${tenant}/admin/registrations/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify(params),
      }),
    onSuccess: async (res) => {
      toast({ title: "Updated", description: res.message, variant: "success" });
      setApproveTarget(null);
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "registrations"],
      });
    },
    onError: (err) => {
      toast({
        title: "Action failed",
        description: err instanceof Error ? err.message : "Could not process request",
        variant: "error",
      });
    },
  });

  const columns: DataTableColumn<RegistrationRow>[] = [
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
      key: "course",
      header: "Requested Course & Batch",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{r.course.course_name}</p>
          <p className="text-muted-foreground">
            Preferred: {r.preferred_batch?.batch_name ?? r.preferred_batch_type}
            {r.assigned_batch ? ` • Assigned: ${r.assigned_batch.batch_name}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "plan",
      header: "Plan & Amount",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{formatMoney(r.quoted_amount, currency)}</p>
          <p className="capitalize text-muted-foreground">
            {r.selected_plan} • {r.selected_payment_method}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.approval_status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) =>
        r.approval_status === "PENDING" ? (
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setApproveTarget(r);
                setAssignedBatchId(r.preferred_batch_id ?? "");
                setCustomAmount(String(r.quoted_amount));
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Assign Batch
            </button>
            <button
              type="button"
              onClick={() =>
                reviewMutation.mutate({ id: r.id, action: "REJECT" })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <XCircle className="h-3.5 w-3.5" /> Reject
            </button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Processed</span>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Course Registration Requests"
        description="Approve student course purchase applications and assign them into matching batches."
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
        filters={
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
          >
            <option value="">All Requests</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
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
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        mode="create"
        title={`Approve & Assign Batch: ${approveTarget?.student.std_name ?? ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!approveTarget) return;
          reviewMutation.mutate({
            id: approveTarget.id,
            action: "APPROVE",
            assigned_batch_id: assignedBatchId,
            custom_amount: customAmount ? Number(customAmount) : undefined,
          });
        }}
        isSubmitting={reviewMutation.isPending}
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Assign to Batch *</label>
            <select
              required
              value={assignedBatchId}
              onChange={(e) => setAssignedBatchId(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Select Batch</option>
              {(batchesRes?.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_name} ({b.batch_type})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">
              Net Agreed Fee Amount ({currency})
            </label>
            <input
              type="number"
              step="0.01"
              value={customAmount}
              onChange={(e) => setCustomAmount(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
        </div>
      </FormModal>
    </div>
  );
}
