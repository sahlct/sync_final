"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface CoachPaymentRow {
  id: string;
  amount: string;
  paid_amount: string;
  payment_status: string;
  paid_at: string | null;
  notes: string | null;
  coach: {
    id: string;
    coach_name: string;
    email: string;
    salary_mode: string;
  };
  batch: { id: string; batch_name: string } | null;
  class_schedule: {
    id: string;
    title: string;
    schedule_date: string;
    session_status: string;
  } | null;
}

export default function CoachPaymentsPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [payTarget, setPayTarget] = useState<CoachPaymentRow | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [referenceNo, setReferenceNo] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "coach-payments", { page, limit, search, statusFilter }],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        payment_status: statusFilter,
      });
      return apiRequest<CoachPaymentRow[]>(
        `/api/tenant/${tenant}/admin/batches/coach-payments${qs}`
      );
    },
  });

  const payMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/admin/batches/coach-payments`, {
        method: "POST",
        body: JSON.stringify({
          payment_id: payTarget!.id,
          pay_amount: Number(payAmount),
          payment_method: payMethod,
          reference_no: referenceNo || null,
        }),
      }),
    onSuccess: async (res) => {
      toast({ title: "Payment recorded", description: res.message, variant: "success" });
      setPayTarget(null);
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "coach-payments"],
      });
    },
    onError: (err) => {
      toast({
        title: "Payment failed",
        description: err instanceof Error ? err.message : "Could not process payout",
        variant: "error",
      });
    },
  });

  const columns: DataTableColumn<CoachPaymentRow>[] = [
    {
      key: "coach",
      header: "Coach",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.coach.coach_name}</p>
          <p className="text-xs text-muted-foreground">{r.coach.salary_mode}</p>
        </div>
      ),
    },
    {
      key: "class",
      header: "Completed Class / Batch",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.class_schedule?.title ?? "-"}</p>
          <p className="text-muted-foreground">
            {r.batch?.batch_name ?? "-"}
            {r.class_schedule?.schedule_date
              ? ` • ${formatTenantDateOnly(r.class_schedule.schedule_date, tz)}`
              : ""}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (r) => <span className="font-semibold">{formatMoney(r.amount, currency)}</span>,
    },
    {
      key: "paid",
      header: "Paid / Pending",
      render: (r) => {
        const pending = Math.max(0, Number(r.amount) - Number(r.paid_amount));
        return (
          <div className="text-xs">
            <p className="text-emerald-600 dark:text-emerald-400">
              Paid: {formatMoney(r.paid_amount, currency)}
            </p>
            <p className="text-amber-600 dark:text-amber-400">
              Pending: {formatMoney(pending, currency)}
            </p>
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.payment_status} />,
    },
    {
      key: "actions",
      header: "Action",
      className: "text-right",
      render: (r) => {
        const pending = Math.max(0, Number(r.amount) - Number(r.paid_amount));
        return pending > 0 ? (
          <button
            type="button"
            onClick={() => {
              setPayTarget(r);
              setPayAmount(String(pending));
              setPayMethod("cash");
              setReferenceNo("");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Banknote className="h-3.5 w-3.5" /> Pay Coach
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">Settled</span>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Coach Payments (Completed Classes)"
        description="View coach payouts accrued from completed classes and settle payments (automatically records Daily Statement expenses)."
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
            <option value="">All Payment Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="PARTIAL">Partial</option>
            <option value="PAID">Paid</option>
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
        open={!!payTarget}
        onClose={() => setPayTarget(null)}
        mode="create"
        title={`Pay Coach: ${payTarget?.coach.coach_name ?? ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          payMutation.mutate();
        }}
        isSubmitting={payMutation.isPending}
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Payout Amount ({currency}) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Payment Method</label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="emailmoney">Email Money</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Reference No</label>
            <input
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
        </div>
      </FormModal>
    </div>
  );
}
