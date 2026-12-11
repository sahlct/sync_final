"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, PlusCircle, RotateCcw } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { formatMoney, formatTenantDateTime } from "@/lib/timezone";

interface EnrollmentFeeInfo {
  id: string;
  batch_id: string;
  batch_name: string;
  course_name: string;
  allowed_payment_methods: string[];
  fee_plan: string;
  total_amount: number;
  offer_amount: number;
  net_amount: number;
  paid_amount: number;
  pending_amount: number;
  transactions: Array<{
    id: string;
    receipt_no: string;
    transaction_type: string;
    amount: string;
    payment_method: string;
    gateway: string | null;
    payment_date: string;
    refund_reason: string | null;
  }>;
}

interface FeeEntryStudentRow {
  id: string;
  std_name: string;
  email: string;
  contact_no: string;
  total_net_amount: number;
  total_paid_amount: number;
  total_pending_amount: number;
  enrollments: EnrollmentFeeInfo[];
}

export default function FeeEntryListPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");

  const [actionMode, setActionMode] = useState<"VIEW" | "ADD" | "REFUND" | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<FeeEntryStudentRow | null>(
    null
  );
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [gateway, setGateway] = useState("manual");
  const [refundReason, setRefundReason] = useState("");
  const [notes, setNotes] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "fees-entry", { page, limit, search }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search });
      return apiRequest<FeeEntryStudentRow[]>(`/api/tenant/${tenant}/admin/fees${qs}`);
    },
  });

  const activeEnrollment = selectedStudent?.enrollments.find(
    (e) => e.id === selectedEnrollmentId
  );

  const txMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/admin/fees`, {
        method: "POST",
        body: JSON.stringify({
          enrollment_id: selectedEnrollmentId,
          transaction_type: actionMode === "REFUND" ? "REFUND" : "PAYMENT",
          amount: Number(amount),
          fee_plan: activeEnrollment?.fee_plan ?? "single",
          payment_method: paymentMethod,
          gateway:
            paymentMethod === "cash"
              ? "manual"
              : paymentMethod === "upi"
              ? "concerto_vegaah"
              : paymentMethod === "card"
              ? "stripeconnect"
              : paymentMethod === "emailmoney"
              ? "zumrails"
              : gateway,
          refund_reason: actionMode === "REFUND" ? refundReason : null,
          notes: notes || null,
        }),
      }),
    onSuccess: async (res) => {
      toast({ title: "Success", description: res.message, variant: "success" });
      setActionMode(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "fees-entry"] });
    },
    onError: (err) => {
      toast({
        title: "Transaction failed",
        description: err instanceof Error ? err.message : "Could not process fee",
        variant: "error",
      });
    },
  });

  function openAction(row: FeeEntryStudentRow, mode: "VIEW" | "ADD" | "REFUND") {
    setSelectedStudent(row);
    const first = row.enrollments[0];
    setSelectedEnrollmentId(first?.id ?? "");
    setActionMode(mode);
    setAmount(
      mode === "ADD"
        ? String(first?.pending_amount ?? 0)
        : mode === "REFUND"
        ? String(first?.paid_amount ?? 0)
        : ""
    );
    setPaymentMethod("cash");
    setGateway("manual");
    setRefundReason("");
    setNotes("");
  }

  const columns: DataTableColumn<FeeEntryStudentRow>[] = [
    {
      key: "student",
      header: "Student",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.std_name}</p>
          <p className="text-xs text-muted-foreground">
            {r.email} • {r.contact_no}
          </p>
        </div>
      ),
    },
    {
      key: "batches",
      header: "Enrolled Batches",
      render: (r) => (
        <span className="text-xs font-medium">
          {r.enrollments.map((e) => e.batch_name).join(", ")}
        </span>
      ),
    },
    {
      key: "net",
      header: "Total Net Fee",
      render: (r) => (
        <span className="font-semibold">
          {formatMoney(r.total_net_amount, currency)}
        </span>
      ),
    },
    {
      key: "paid",
      header: "Paid",
      render: (r) => (
        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
          {formatMoney(r.total_paid_amount, currency)}
        </span>
      ),
    },
    {
      key: "pending",
      header: "Pending",
      render: (r) => (
        <span className="font-semibold text-amber-600 dark:text-amber-400">
          {formatMoney(r.total_pending_amount, currency)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openAction(r, "ADD")}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <PlusCircle className="h-3.5 w-3.5" /> Add Fee
          </button>
          <button
            type="button"
            onClick={() => openAction(r, "REFUND")}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Refund
          </button>
          <button
            type="button"
            onClick={() => openAction(r, "VIEW")}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
          >
            <Eye className="h-3.5 w-3.5" /> View
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Fee Entry List"
        description="Collect student fee payments, issue refunds with reasons, or inspect batch-wise payment history."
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

      {/* Add Fee / Refund / View Modal */}
      <FormModal
        open={!!actionMode && !!selectedStudent}
        onClose={() => setActionMode(null)}
        mode={actionMode === "VIEW" ? "view" : "create"}
        title={
          actionMode === "ADD"
            ? `Add Fee — ${selectedStudent?.std_name}`
            : actionMode === "REFUND"
            ? `Refund Fee — ${selectedStudent?.std_name}`
            : `Payment History — ${selectedStudent?.std_name}`
        }
        size="lg"
        hideFooter={actionMode === "VIEW"}
        onSubmit={
          actionMode === "VIEW"
            ? undefined
            : (e) => {
                e.preventDefault();
                txMutation.mutate();
              }
        }
        isSubmitting={txMutation.isPending}
        submitLabel={actionMode === "REFUND" ? "Process Refund" : "Record Payment"}
      >
        {selectedStudent && (
          <div className="space-y-4">
            {/* Batch Selector (essential when student has multiple batches) */}
            <div className="space-y-1">
              <label className="text-xs font-medium">Select Student Batch *</label>
              <select
                value={selectedEnrollmentId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedEnrollmentId(nextId);
                  const found = selectedStudent.enrollments.find(
                    (en) => en.id === nextId
                  );
                  if (found && actionMode === "ADD") {
                    setAmount(String(found.pending_amount));
                  } else if (found && actionMode === "REFUND") {
                    setAmount(String(found.paid_amount));
                  }
                }}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                {selectedStudent.enrollments.map((en) => (
                  <option key={en.id} value={en.id}>
                    {en.course_name} — {en.batch_name}
                  </option>
                ))}
              </select>
            </div>

            {activeEnrollment && (
              <div className="grid grid-cols-3 gap-3 rounded-xl border border-border bg-background p-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Total Net</p>
                  <p className="font-bold">
                    {formatMoney(activeEnrollment.net_amount, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Currently Paid</p>
                  <p className="font-bold text-emerald-600">
                    {formatMoney(activeEnrollment.paid_amount, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Pending</p>
                  <p className="font-bold text-amber-600">
                    {formatMoney(activeEnrollment.pending_amount, currency)}
                  </p>
                </div>
              </div>
            )}

            {actionMode === "VIEW" && activeEnrollment && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">
                  Batch Payment &amp; Refund Ledger
                </h3>
                {activeEnrollment.transactions.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    No transactions recorded for this batch.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeEnrollment.transactions.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold">
                            {t.receipt_no} • {t.payment_method}
                            {t.gateway ? ` (${t.gateway})` : ""}
                          </p>
                          <p className="text-muted-foreground">
                            {formatTenantDateTime(t.payment_date, tz)}
                          </p>
                          {t.refund_reason && (
                            <p className="text-rose-500">Reason: {t.refund_reason}</p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="font-bold">
                            {formatMoney(t.amount, currency)}
                          </p>
                          <StatusBadge value={t.transaction_type} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(actionMode === "ADD" || actionMode === "REFUND") && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium">
                    {actionMode === "REFUND" ? "Refund Amount" : "Paying Amount"} (
                    {currency}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  >
                    {(activeEnrollment?.allowed_payment_methods ?? ["cash"]).map(
                      (m) => (
                        <option key={m} value={m}>
                          {m.toUpperCase()}
                        </option>
                      )
                    )}
                  </select>
                </div>
                {actionMode === "REFUND" && (
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-medium">Refund Reason *</label>
                    <input
                      required
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder="Explain reason for refund..."
                      className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                    />
                  </div>
                )}
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium">Notes</label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </FormModal>
    </div>
  );
}
