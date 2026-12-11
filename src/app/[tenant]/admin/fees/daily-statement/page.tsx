"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatsCard } from "@/components/ui/StatsCard";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { formatMoney, formatTenantDateTime } from "@/lib/timezone";

interface StatementRow {
  id: string;
  entry_date: string;
  entry_type: "INCOME" | "EXPENSE";
  category: string;
  title: string;
  amount: string;
  payment_method: string;
  notes: string | null;
}

interface DailyStatementResponse {
  entries: StatementRow[];
  summary: {
    totalIncome: number;
    totalExpense: number;
    netBalance: number;
  };
}

export default function DailyStatementPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [entryType, setEntryType] = useState("");
  const [category, setCategory] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    entry_type: "EXPENSE" as "INCOME" | "EXPENSE",
    category: "EQUIPMENT",
    title: "",
    amount: "",
    payment_method: "cash",
    notes: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: [
      "admin",
      tenant,
      "daily-statement",
      { page, limit, search, entryType, category, startDate, endDate },
    ],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        entry_type: entryType,
        category,
        start_date: startDate,
        end_date: endDate,
      });
      return apiRequest<DailyStatementResponse>(
        `/api/tenant/${tenant}/admin/fees/daily-statement${qs}`
      );
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/admin/fees/daily-statement`, {
        method: "POST",
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      }),
    onSuccess: async () => {
      toast({ title: "Statement entry added", variant: "success" });
      setModalOpen(false);
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "daily-statement"],
      });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not add entry",
        variant: "error",
      });
    },
  });

  const columns: DataTableColumn<StatementRow>[] = [
    {
      key: "date",
      header: "Date & Time",
      render: (r) => (
        <span className="text-xs">{formatTenantDateTime(r.entry_date, tz)}</span>
      ),
    },
    {
      key: "title",
      header: "Particulars",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.title}</p>
          <p className="text-xs text-muted-foreground">{r.notes || r.category}</p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (r) => (
        <span className="rounded-lg bg-muted px-2 py-0.5 text-xs font-medium">
          {r.category}
        </span>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (r) => <StatusBadge value={r.entry_type} />,
    },
    {
      key: "amount",
      header: "Amount",
      className: "text-right",
      render: (r) => (
        <span
          className={`font-bold ${
            r.entry_type === "INCOME"
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-rose-600 dark:text-rose-400"
          }`}
        >
          {r.entry_type === "INCOME" ? "+" : "-"}
          {formatMoney(r.amount, currency)}
        </span>
      ),
    },
  ];

  const sum = data?.data?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Statement (Income & Expense)"
        description="Track daily fee income, refunds, coach payouts, and manual operating income/expenses."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatsCard
          title="Total Income"
          value={formatMoney(sum?.totalIncome ?? 0, currency)}
          icon={<TrendingUp className="h-5 w-5" />}
          accent="emerald"
        />
        <StatsCard
          title="Total Expense"
          value={formatMoney(sum?.totalExpense ?? 0, currency)}
          icon={<TrendingDown className="h-5 w-5" />}
          accent="rose"
        />
        <StatsCard
          title="Net Balance"
          value={formatMoney(sum?.netBalance ?? 0, currency)}
          icon={<Wallet className="h-5 w-5" />}
          accent="indigo"
        />
      </div>

      <DataTable
        columns={columns}
        data={data?.data?.entries ?? []}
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
              value={entryType}
              onChange={(e) => {
                setEntryType(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">Income &amp; Expense</option>
              <option value="INCOME">Income Only</option>
              <option value="EXPENSE">Expense Only</option>
            </select>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Categories</option>
              {[
                "FEE_COLLECTION",
                "FEE_REFUND",
                "COACH_PAYOUT",
                "VENUE_RENT",
                "EQUIPMENT",
                "UTILITIES",
                "OTHER",
              ].map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
            />
          </div>
        }
        actions={
          <button
            type="button"
            onClick={() => {
              setForm({
                entry_type: "EXPENSE",
                category: "EQUIPMENT",
                title: "",
                amount: "",
                payment_method: "cash",
                notes: "",
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Add Income / Expense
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
        title="Add Daily Statement Entry"
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        isSubmitting={createMutation.isPending}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-medium">Entry Type *</label>
            <select
              value={form.entry_type}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  entry_type: e.target.value as "INCOME" | "EXPENSE",
                }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="INCOME">INCOME</option>
              <option value="EXPENSE">EXPENSE</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Category *</label>
            <select
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              {[
                "VENUE_RENT",
                "EQUIPMENT",
                "UTILITIES",
                "SPONSORSHIP",
                "MERCHANDISE",
                "OTHER",
              ].map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium">Title / Description *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Amount ({currency}) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Payment Method</label>
            <select
              value={form.payment_method}
              onChange={(e) =>
                setForm((f) => ({ ...f, payment_method: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="emailmoney">Email Money</option>
            </select>
          </div>
        </div>
      </FormModal>
    </div>
  );
}
