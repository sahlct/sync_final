"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { PortalGuard } from "@/components/ui/PortalGuard";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
import { formatTenantDateTime } from "@/lib/timezone";

interface AdminRoleOption {
  id: string;
  name: string;
  slug: string;
  portal_type: "ADMIN";
  is_system: boolean;
  description: string | null;
  status: number;
  role_permissions: Array<{ permission_id: string }>;
}

interface AdminUserRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar: string | null;
  status: number;
  last_login_at: string | null;
  created_at: string;
  user_roles: Array<{
    role: {
      id: string;
      name: string;
      slug: string;
      portal_type: "ADMIN";
      is_system: boolean;
      _count: { role_permissions: number };
    };
  }>;
}

const EMPTY_USER = {
  full_name: "",
  email: "",
  phone: "",
  password: "",
  role_ids: [] as string[],
  status: 1,
};

export default function AdminUsersPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_USER);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRow | null>(null);

  const { data: adminRolesRes } = useQuery({
    queryKey: ["admin", tenant, "admin-roles-options-for-users"],
    queryFn: () =>
      apiRequest<AdminRoleOption[]>(
        `/api/tenant/${tenant}/admin/roles?portal_type=ADMIN&limit=100&status=1`
      ),
  });

  const { data, isLoading } = useQuery({
    queryKey: [
      "admin",
      tenant,
      "rbac-users",
      { page, limit, search, roleFilter, statusFilter },
    ],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        role_id: roleFilter,
        status: statusFilter,
      });
      return apiRequest<AdminUserRow[]>(`/api/tenant/${tenant}/admin/users${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (form.role_ids.length === 0) {
        throw new Error("Please select at least one Admin role for this user");
      }
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/users`, {
          method: "POST",
          body: JSON.stringify(form),
        });
      }
      const payload = {
        full_name: form.full_name,
        email: form.email,
        phone: form.phone,
        role_ids: form.role_ids,
        status: form.status,
        ...(form.password.trim() ? { password: form.password.trim() } : {}),
      };
      return apiRequest(`/api/tenant/${tenant}/admin/users/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Admin user created" : "Admin user updated",
        description: res.message,
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "rbac-users"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "roles"] });
    },
    onError: (err) => {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Could not save admin user",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/users/${id}`, {
        method: "DELETE",
      }),
    onSuccess: async (res) => {
      toast({ title: "User removed", description: res.message, variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "rbac-users"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "roles"] });
    },
    onError: (err) => {
      toast({
        title: "Delete blocked",
        description: err instanceof Error ? err.message : "Could not delete user",
        variant: "error",
      });
    },
  });

  const adminRoles = adminRolesRes?.data ?? [];

  const columns: DataTableColumn<AdminUserRow>[] = [
    {
      key: "user",
      header: "Admin User",
      render: (r) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-xs font-bold text-indigo-600 dark:text-indigo-300">
            {r.full_name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate font-semibold text-foreground">{r.full_name}</p>
              {session?.user?.id === r.id && (
                <span className="rounded-md bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  You
                </span>
              )}
            </div>
            <p className="truncate text-xs text-muted-foreground">{r.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      render: (r) => <span className="text-xs">{r.phone || "-"}</span>,
    },
    {
      key: "roles",
      header: "Assigned Admin Roles",
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.user_roles.map((ur) => (
            <span
              key={ur.role.id}
              className="inline-flex items-center gap-1 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300"
            >
              {ur.role.name}
              <span className="text-[10px] opacity-75">
                ({ur.role._count.role_permissions} perms)
              </span>
            </span>
          ))}
        </div>
      ),
    },
    {
      key: "last_login",
      header: "Last Login",
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {formatTenantDateTime(r.last_login_at, tz)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => {
        const isSelf = session?.user?.id === r.id;
        return (
          <div className="flex justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => {
                setModalMode("edit");
                setEditingId(r.id);
                setForm({
                  full_name: r.full_name,
                  email: r.email,
                  phone: r.phone ?? "",
                  password: "",
                  role_ids: r.user_roles.map((ur) => ur.role.id),
                  status: r.status,
                });
                setModalOpen(true);
              }}
              className="h-8 w-8 text-indigo-600 hover:bg-indigo-500/10"
              title="Edit Admin User & Roles"
            >
              <Edit className="h-4 w-4" />
            </Button>
            {!isSelf && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setDeleteTarget(r)}
                className="h-8 w-8 text-rose-600 hover:bg-rose-500/10"
                title="Delete Admin User"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <PortalGuard allowedPortals={["ADMIN"]} requiredPermission="admin.roles.view">
      <div className="space-y-6">
        <PageHeader
          title="Admin Users"
          description="Create and manage Admin portal staff users with separate Admin roles and module permissions."
          actions={
            <Link
              href={`/${tenant}/admin/roles`}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
            >
              <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Roles &amp; Permissions
            </Link>
          }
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
            <div className="flex flex-wrap gap-2">
              <AppSelect
                value={roleFilter}
                onValueChange={(val) => {
                  setRoleFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "", label: "All Admin Roles" },
                  ...adminRoles.map((r) => ({
                    value: r.id,
                    label: r.name,
                  })),
                ]}
                className="w-48"
              />
              <AppSelect
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "", label: "All Status" },
                  { value: "1", label: "Active" },
                  { value: "0", label: "Inactive" },
                ]}
                className="w-36"
              />
            </div>
          }
          actions={
            <Button
              type="button"
              onClick={() => {
                setModalMode("create");
                setEditingId(null);
                const defaultAdminRole =
                  adminRoles.find((r) => !r.is_system) ?? adminRoles[0];
                setForm({
                  ...EMPTY_USER,
                  role_ids: defaultAdminRole ? [defaultAdminRole.id] : [],
                });
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Create Admin User
            </Button>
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
          mode={modalMode}
          title={modalMode === "create" ? "Create Admin User" : "Edit Admin User & Roles"}
          subtitle="Admin users can log in to manage permitted Admin portal modules. Create Coaches, Students, and Parents in their dedicated sections."
          size="xl"
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          isSubmitting={saveMutation.isPending}
        >
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Full Name *</Label>
                <Input
                  required
                  value={form.full_name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, full_name: e.target.value }))
                  }
                  placeholder="e.g. Anita Sharma"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Email *</Label>
                <Input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, email: e.target.value }))
                  }
                  placeholder="admin@academy.com"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input
                  value={form.phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, phone: e.target.value }))
                  }
                  placeholder="+91 98765 43210"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>
                  {modalMode === "create"
                    ? "Password *"
                    : "New Password (optional — leave blank to keep current)"}
                </Label>
                <Input
                  type="password"
                  required={modalMode === "create"}
                  minLength={modalMode === "create" ? 6 : undefined}
                  value={form.password}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, password: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <AppSelect
                  value={String(form.status)}
                  onValueChange={(val) =>
                    setForm((f) => ({ ...f, status: Number(val) }))
                  }
                  options={[
                    { value: "1", label: "Active" },
                    { value: "0", label: "Inactive" },
                  ]}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Label className="text-sm font-semibold">
                    Assign Admin Roles &amp; Permissions *
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Select one or more Admin roles to define exact Admin portal permissions for this staff user.
                  </p>
                </div>
                <Link
                  href={`/${tenant}/admin/roles`}
                  className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  + Create Custom Admin Role
                </Link>
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-background p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase text-foreground">
                      Admin Portal Roles
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Only Admin roles are available here
                    </p>
                  </div>
                  <StatusBadge value="ADMIN" />
                </div>

                {adminRoles.length === 0 ? (
                  <p className="py-3 text-xs text-muted-foreground">
                    No active Admin roles available.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {adminRoles.map((r) => {
                      const checked = form.role_ids.includes(r.id);
                      return (
                        <label
                          key={r.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-xs transition-colors ${
                            checked
                              ? "border-indigo-600 bg-indigo-500/10"
                              : "border-border bg-card hover:bg-muted/40"
                          }`}
                        >
                          <Checkbox
                            className="mt-0.5"
                            checked={checked}
                            onCheckedChange={() =>
                              setForm((f) => ({
                                ...f,
                                role_ids: checked
                                  ? f.role_ids.filter((id) => id !== r.id)
                                  : [...f.role_ids, r.id],
                              }))
                            }
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="truncate font-semibold text-foreground">
                                {r.name}
                              </span>
                              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {r.role_permissions.length} perms
                              </span>
                            </div>
                            {r.description && (
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                                {r.description}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </FormModal>

        <DeleteConfirmModal
          open={!!deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() =>
            deleteTarget && deleteMutation.mutate(deleteTarget.id)
          }
          itemName={
            deleteTarget
              ? `${deleteTarget.full_name} (${deleteTarget.email})`
              : undefined
          }
          isDeleting={deleteMutation.isPending}
        />
      </div>
    </PortalGuard>
  );
}
