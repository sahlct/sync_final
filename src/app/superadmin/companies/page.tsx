"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Edit,
  ExternalLink,
  Eye,
  Plus,
  Trash2,
} from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { CloudImage } from "@/components/ui/CloudImage";
import { COMMON_CURRENCIES, COMMON_TIMEZONES, formatTenantDateOnly } from "@/lib/timezone";

interface CompanyRecord {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  logo: string | null;
  timezone: string;
  currency: string;
  subscription_plan: string;
  max_users: number;
  status: number;
  created_at: string;
  _count: {
    users: number;
    students: number;
    coaches: number;
    courses: number;
    batches: number;
  };
  users: Array<{
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
  }>;
}

const EMPTY_FORM = {
  name: "",
  slug: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  country: "",
  logo: "",
  timezone: "UTC",
  currency: "USD",
  subscription_plan: "PRO",
  max_users: 500,
  status: 1,
  admin_user_id: "",
  admin_name: "",
  admin_email: "",
  admin_phone: "",
  admin_password: "",
};

export default function CompaniesManagementPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const [viewTarget, setViewTarget] = useState<CompanyRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CompanyRecord | null>(null);

  const queryKey = ["superadmin", "companies", { page, limit, search, statusFilter }];
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const qs = buildQueryString({ page, limit, search, status: statusFilter });
      return apiRequest<CompanyRecord[]>(`/api/superadmin/companies${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (modalMode === "create") {
        return apiRequest("/api/superadmin/companies", {
          method: "POST",
          body: JSON.stringify(form),
        });
      }
      return apiRequest(`/api/superadmin/companies/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Company created" : "Company updated",
        description: res.message,
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["superadmin", "companies"] });
      await queryClient.invalidateQueries({ queryKey: ["superadmin", "dashboard"] });
    },
    onError: (err) => {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Could not save company",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest(`/api/superadmin/companies/${id}`, { method: "DELETE" });
    },
    onSuccess: async () => {
      toast({ title: "Company deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["superadmin", "companies"] });
    },
    onError: (err) => {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete company",
        variant: "error",
      });
    },
  });

  function openCreate() {
    setModalMode("create");
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(c: CompanyRecord) {
    const primaryAdmin = c.users?.[0];
    setModalMode("edit");
    setEditingId(c.id);
    setForm({
      name: c.name,
      slug: c.slug,
      email: c.email ?? "",
      phone: c.phone ?? "",
      address: c.address ?? "",
      city: c.city ?? "",
      state: c.state ?? "",
      country: c.country ?? "",
      logo: c.logo ?? "",
      timezone: c.timezone,
      currency: c.currency,
      subscription_plan: c.subscription_plan,
      max_users: c.max_users,
      status: c.status,
      admin_user_id: primaryAdmin?.id ?? "",
      admin_name: primaryAdmin?.full_name ?? "",
      admin_email: primaryAdmin?.email ?? "",
      admin_phone: primaryAdmin?.phone ?? "",
      admin_password: "",
    });
    setModalOpen(true);
  }

  const columns: DataTableColumn<CompanyRecord>[] = [
    {
      key: "name",
      header: "Company / Tenant",
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.logo ? (
            <CloudImage
              src={row.logo}
              alt={row.name}
              width={80}
              height={80}
              className="h-9 w-9 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/12 text-xs font-bold text-indigo-600 dark:text-indigo-400">
              {row.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-semibold text-foreground">{row.name}</p>
            <Link
              href={`/${row.slug}/login`}
              target="_blank"
              className="inline-flex items-center gap-1 font-mono text-xs text-indigo-600 hover:underline dark:text-indigo-400"
            >
              /{row.slug}/login <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>
      ),
    },
    {
      key: "admin",
      header: "Company Superadmin",
      render: (row) => {
        const adm = row.users?.[0];
        return adm ? (
          <div className="text-xs">
            <p className="font-medium text-foreground">{adm.full_name}</p>
            <p className="text-muted-foreground">{adm.email}</p>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        );
      },
    },
    {
      key: "timezone",
      header: "Timezone & Currency",
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium">{row.timezone}</p>
          <p className="text-muted-foreground">{row.currency} • {row.subscription_plan}</p>
        </div>
      ),
    },
    {
      key: "counts",
      header: "Scale",
      render: (row) => (
        <div className="text-xs text-muted-foreground">
          {row._count.students} students • {row._count.coaches} coaches •{" "}
          {row._count.courses} courses
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge value={row.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setViewTarget(row)}
            title="View details"
            className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => openEdit(row)}
            title="Edit company"
            className="rounded-lg p-1.5 text-indigo-600 transition hover:bg-indigo-500/10 dark:text-indigo-400"
          >
            <Edit className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(row)}
            title="Delete company"
            className="rounded-lg p-1.5 text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Companies & Tenants"
        description="Provision sports academy companies, tenant URLs, timezones, and primary company administrators."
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
        searchPlaceholder="Search company, slug, email, city..."
        filters={
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Status</option>
            <option value="1">Active (1)</option>
            <option value="0">Inactive (0)</option>
          </select>
        }
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Company
          </button>
        }
        page={page}
        limit={limit}
        total={data?.meta?.total ?? 0}
        totalPages={data?.meta?.totalPages ?? 1}
        onPageChange={setPage}
        onLimitChange={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      {/* Unified Create / Edit Modal */}
      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        mode={modalMode}
        title={modalMode === "create" ? "Register New Company" : "Edit Company"}
        subtitle="Creates the tenant workspace, default RBAC roles, dynamic sidebar, and company superadmin."
        size="xl"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-6">
          <ImageUploadField
            label="Company Logo"
            value={form.logo}
            folder="logos"
            onChange={(url) => setForm((f) => ({ ...f, logo: url }))}
          />

          <div>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              1. Company &amp; Localization Details
            </h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Company Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((f) => ({
                      ...f,
                      name: val,
                      ...(modalMode === "create"
                        ? {
                            slug: val
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, "-")
                              .replace(/(^-|-$)/g, ""),
                          }
                        : {}),
                    }));
                  }}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Tenant Slug * (URL)</label>
                <input
                  required
                  value={form.slug}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                    }))
                  }
                  placeholder="apex-academy"
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Timezone *</label>
                <select
                  value={form.timezone}
                  onChange={(e) => setForm((f) => ({ ...f, timezone: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Currency</label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  {COMMON_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Company Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">City</label>
                <input
                  value={form.city}
                  onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">State</label>
                <input
                  value={form.state}
                  onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Country</label>
                <input
                  value={form.country}
                  onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Plan</label>
                <select
                  value={form.subscription_plan}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, subscription_plan: e.target.value }))
                  }
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="STARTER">STARTER</option>
                  <option value="PRO">PRO</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Max Users</label>
                <input
                  type="number"
                  min={1}
                  value={form.max_users}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, max_users: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Status</label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, status: Number(e.target.value) }))
                  }
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value={1}>Active (1)</option>
                  <option value={0}>Inactive (0)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              2. Company Superadmin Credentials
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Admin Full Name *</label>
                <input
                  required
                  value={form.admin_name}
                  onChange={(e) => setForm((f) => ({ ...f, admin_name: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Admin Email *</label>
                <input
                  type="email"
                  required
                  value={form.admin_email}
                  onChange={(e) => setForm((f) => ({ ...f, admin_email: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Admin Phone</label>
                <input
                  value={form.admin_phone}
                  onChange={(e) => setForm((f) => ({ ...f, admin_phone: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">
                  {modalMode === "create"
                    ? "Admin Password *"
                    : "New Password (leave blank to keep current)"}
                </label>
                <input
                  type="password"
                  required={modalMode === "create"}
                  value={form.admin_password}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, admin_password: e.target.value }))
                  }
                  placeholder={modalMode === "edit" ? "Unchanged" : "Minimum 6 chars"}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      </FormModal>

      {/* View Company Details Modal */}
      <FormModal
        open={!!viewTarget}
        onClose={() => setViewTarget(null)}
        mode="view"
        title={viewTarget?.name ?? "Company Details"}
        hideFooter
        size="lg"
      >
        {viewTarget && (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-background p-3">
                <p className="text-xs text-muted-foreground">Tenant Login URL</p>
                <Link
                  href={`/${viewTarget.slug}/login`}
                  target="_blank"
                  className="mt-1 inline-flex items-center gap-1 font-mono font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  /{viewTarget.slug}/login <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="rounded-xl border border-border bg-background p-3">
                <p className="text-xs text-muted-foreground">Timezone &amp; Currency</p>
                <p className="mt-1 font-semibold">
                  {viewTarget.timezone} ({viewTarget.currency})
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background p-3">
                <p className="text-xs text-muted-foreground">Company Admin</p>
                <p className="mt-1 font-semibold">
                  {viewTarget.users?.[0]?.full_name ?? "-"} (
                  {viewTarget.users?.[0]?.email ?? "-"})
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background p-3">
                <p className="text-xs text-muted-foreground">Created At</p>
                <p className="mt-1 font-semibold">
                  {formatTenantDateOnly(viewTarget.created_at, "UTC")}
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-background p-4">
              <p className="text-xs font-semibold uppercase text-muted-foreground">
                Organization Usage
              </p>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-muted-foreground">Students</p>
                  <p className="text-lg font-bold">{viewTarget._count.students}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Coaches</p>
                  <p className="text-lg font-bold">{viewTarget._count.coaches}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Courses</p>
                  <p className="text-lg font-bold">{viewTarget._count.courses}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Batches</p>
                  <p className="text-lg font-bold">{viewTarget._count.batches}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.name}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
