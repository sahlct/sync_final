"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import type { PortalType } from "@prisma/client";

interface PermissionItem {
  id: string;
  module_code: string;
  module_name: string;
  portal_scope: PortalType;
  action: string;
  code: string;
}

interface RoleRow {
  id: string;
  name: string;
  slug: string;
  portal_type: PortalType;
  is_system: boolean;
  description: string | null;
  status: number;
  role_permissions: Array<{ permission_id: string; permission: { code: string } }>;
  _count: { user_roles: number };
}

interface TenantUserRow {
  id: string;
  full_name: string;
  email: string;
  user_roles: Array<{
    role: { id: string; name: string; portal_type: PortalType };
  }>;
}

export default function RolesAndPermissionsPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"roles" | "users">("roles");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    portal_type: "ADMIN" as "ADMIN" | "COACH" | "STUDENT" | "PARENT",
    description: "",
    permission_ids: [] as string[],
    status: 1,
  });
  const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);

  const [userAssignTarget, setUserAssignTarget] = useState<TenantUserRow | null>(null);
  const [selectedUserRoleIds, setSelectedUserRoleIds] = useState<string[]>([]);

  const { data: permsRes } = useQuery({
    queryKey: ["admin", tenant, "permissions-catalog"],
    queryFn: () =>
      apiRequest<PermissionItem[]>(`/api/tenant/${tenant}/admin/permissions`),
  });

  const { data: rolesRes, isLoading } = useQuery({
    queryKey: ["admin", tenant, "roles", { page, limit, search }],
    queryFn: () =>
      apiRequest<RoleRow[]>(
        `/api/tenant/${tenant}/admin/roles?page=${page}&limit=${limit}&search=${encodeURIComponent(
          search
        )}`
      ),
  });

  const { data: usersRes } = useQuery({
    queryKey: ["admin", tenant, "user-roles"],
    queryFn: () =>
      apiRequest<TenantUserRow[]>(`/api/tenant/${tenant}/admin/user-roles`),
  });

  const saveRoleMutation = useMutation({
    mutationFn: () => {
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/roles`, {
          method: "POST",
          body: JSON.stringify(form),
        });
      }
      return apiRequest(`/api/tenant/${tenant}/admin/roles/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
    },
    onSuccess: async (res) => {
      toast({ title: "RBAC role saved", description: res.message, variant: "success" });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "roles"] });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not save role",
        variant: "error",
      });
    },
  });

  const deleteRoleMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/roles/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Role deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "roles"] });
    },
    onError: (err) => {
      toast({
        title: "Delete blocked",
        description: err instanceof Error ? err.message : "Error deleting role",
        variant: "error",
      });
    },
  });

  const assignUserRolesMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/admin/user-roles`, {
        method: "POST",
        body: JSON.stringify({
          user_id: userAssignTarget!.id,
          role_ids: selectedUserRoleIds,
        }),
      }),
    onSuccess: async (res) => {
      toast({ title: "User roles updated", description: res.message, variant: "success" });
      setUserAssignTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "user-roles"] });
    },
    onError: (err) => {
      toast({
        title: "Failed",
        description: err instanceof Error ? err.message : "Could not update user roles",
        variant: "error",
      });
    },
  });

  const scopedPermissions = (permsRes?.data ?? []).filter(
    (p) => p.portal_scope === form.portal_type
  );
  const groupedPermissions = scopedPermissions.reduce<
    Record<string, PermissionItem[]>
  >((acc, p) => {
    acc[p.module_name] = acc[p.module_name] ?? [];
    acc[p.module_name].push(p);
    return acc;
  }, {});

  const roleColumns: DataTableColumn<RoleRow>[] = [
    {
      key: "name",
      header: "Role Name",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.name}</p>
          <p className="text-xs text-muted-foreground">{r.description || r.slug}</p>
        </div>
      ),
    },
    {
      key: "portal",
      header: "Portal Module",
      render: (r) => <StatusBadge value={r.portal_type} />,
    },
    {
      key: "perms",
      header: "Permissions",
      render: (r) => (
        <span className="text-xs font-medium">
          {r.role_permissions.length} granted • {r._count.user_roles} users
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
      render: (r) => (
        <div className="flex justify-end gap-1">
          <button
            type="button"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setForm({
                name: r.name,
                portal_type: r.portal_type as "ADMIN" | "COACH" | "STUDENT" | "PARENT",
                description: r.description ?? "",
                permission_ids: r.role_permissions.map((rp) => rp.permission_id),
                status: r.status,
              });
              setModalOpen(true);
            }}
            className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-500/10"
          >
            <Edit className="h-4 w-4" />
          </button>
          {!r.is_system && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dynamic RBAC — Roles & Permissions"
        description="Create custom roles under Admin, Coach, Student, or Parent portals and dynamically manage module permissions & multi-role user access."
        actions={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab("roles")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                tab === "roles"
                  ? "bg-indigo-600 text-white"
                  : "border border-border bg-card"
              }`}
            >
              <ShieldCheck className="h-4 w-4" /> Roles &amp; Matrix
            </button>
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                tab === "users"
                  ? "bg-indigo-600 text-white"
                  : "border border-border bg-card"
              }`}
            >
              <Users className="h-4 w-4" /> Assign Multi-Role Users
            </button>
          </div>
        }
      />

      {tab === "roles" ? (
        <DataTable
          columns={roleColumns}
          data={rolesRes?.data ?? []}
          rowKey={(r) => r.id}
          isLoading={isLoading}
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          actions={
            <button
              type="button"
              onClick={() => {
                setModalMode("create");
                setEditingId(null);
                setForm({
                  name: "",
                  portal_type: "ADMIN",
                  description: "",
                  permission_ids: [],
                  status: 1,
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Create Custom Role
            </button>
          }
          page={page}
          limit={limit}
          total={rolesRes?.meta?.total ?? 0}
          totalPages={rolesRes?.meta?.totalPages ?? 1}
          onPageChange={setPage}
          onLimitChange={(n) => {
            setLimit(n);
            setPage(1);
          }}
        />
      ) : (
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="space-y-3">
            {(usersRes?.data ?? []).map((u) => (
              <div
                key={u.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="text-sm font-bold">{u.full_name}</p>
                  <p className="text-xs text-muted-foreground">{u.email}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {u.user_roles.map((ur, i) => (
                      <span
                        key={i}
                        className="rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300"
                      >
                        {ur.role.name} ({ur.role.portal_type})
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUserAssignTarget(u);
                    setSelectedUserRoleIds(u.user_roles.map((ur) => ur.role.id));
                  }}
                  className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold hover:bg-muted"
                >
                  Manage Assigned Roles
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Role + Permission Matrix Modal */}
      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        mode={modalMode}
        title={modalMode === "create" ? "Create Role" : "Edit Role Permissions"}
        size="xl"
        onSubmit={(e) => {
          e.preventDefault();
          saveRoleMutation.mutate();
        }}
        isSubmitting={saveRoleMutation.isPending}
      >
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Role Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Fee Manager, Head Coach"
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Portal Scope *</label>
              <select
                disabled={modalMode === "edit"}
                value={form.portal_type}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    portal_type: e.target.value as
                      | "ADMIN"
                      | "COACH"
                      | "STUDENT"
                      | "PARENT",
                    permission_ids: [],
                  }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm disabled:opacity-60"
              >
                <option value="ADMIN">ADMIN</option>
                <option value="COACH">COACH</option>
                <option value="STUDENT">STUDENT</option>
                <option value="PARENT">PARENT</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase text-muted-foreground">
                Module Permissions Matrix ({form.portal_type})
              </p>
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    permission_ids:
                      f.permission_ids.length === scopedPermissions.length
                        ? []
                        : scopedPermissions.map((p) => p.id),
                  }))
                }
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Toggle All
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(groupedPermissions).map(([modName, perms]) => (
                <div
                  key={modName}
                  className="rounded-xl border border-border bg-background p-3"
                >
                  <p className="mb-2 text-xs font-bold">{modName}</p>
                  <div className="flex flex-wrap gap-2">
                    {perms.map((p) => {
                      const checked = form.permission_ids.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs capitalize ${
                            checked
                              ? "border-indigo-600 bg-indigo-500/10 font-semibold text-indigo-600 dark:text-indigo-300"
                              : "border-border"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setForm((f) => ({
                                ...f,
                                permission_ids: checked
                                  ? f.permission_ids.filter((id) => id !== p.id)
                                  : [...f.permission_ids, p.id],
                              }))
                            }
                          />
                          {p.action}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </FormModal>

      {/* Assign Multiple Roles to User Modal */}
      <FormModal
        open={!!userAssignTarget}
        onClose={() => setUserAssignTarget(null)}
        mode="edit"
        title={`Assign Roles: ${userAssignTarget?.full_name ?? ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          assignUserRolesMutation.mutate();
        }}
        isSubmitting={assignUserRolesMutation.isPending}
      >
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Users assigned multiple portal roles will be prompted to choose which portal to enter after login.
          </p>
          {(rolesRes?.data ?? []).map((r) => {
            const checked = selectedUserRoleIds.includes(r.id);
            return (
              <label
                key={r.id}
                className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedUserRoleIds((prev) =>
                        checked ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                      )
                    }
                  />
                  {r.name}
                </span>
                <StatusBadge value={r.portal_type} />
              </label>
            );
          })}
        </div>
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteRoleMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.name}
        isDeleting={deleteRoleMutation.isPending}
      />
    </div>
  );
}
