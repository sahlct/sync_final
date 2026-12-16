"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Eye, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useToast } from "@/components/providers/AppProviders";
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

export default function RolesAndPermissionsPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [portalFilter, setPortalFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [templateRoleId, setTemplateRoleId] = useState("");
  const [form, setForm] = useState({
    name: "",
    portal_type: "ADMIN" as "ADMIN" | "COACH" | "STUDENT" | "PARENT",
    description: "",
    permission_ids: [] as string[],
    status: 1,
  });
  const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);

  const { data: permsRes } = useQuery({
    queryKey: ["admin", tenant, "permissions-catalog"],
    queryFn: () =>
      apiRequest<PermissionItem[]>(`/api/tenant/${tenant}/admin/permissions`),
  });

  const { data: rolesRes, isLoading } = useQuery({
    queryKey: ["admin", tenant, "roles", { page, limit, search, portalFilter }],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        portal_type: portalFilter,
      });
      return apiRequest<RoleRow[]>(`/api/tenant/${tenant}/admin/roles${qs}`);
    },
  });

  const { data: allRolesOptRes } = useQuery({
    queryKey: ["admin", tenant, "roles-all-options"],
    enabled: modalOpen && modalMode === "create",
    queryFn: () =>
      apiRequest<RoleRow[]>(`/api/tenant/${tenant}/admin/roles?limit=100`),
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
      toast({
        title: "RBAC role saved",
        description: res.message,
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "roles"] });
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "roles-all-options"],
      });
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
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "roles-all-options"],
      });
    },
    onError: (err) => {
      toast({
        title: "Delete blocked",
        description: err instanceof Error ? err.message : "Error deleting role",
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

  const copySourceRoles = (allRolesOptRes?.data ?? []).filter(
    (r) => r.portal_type === form.portal_type
  );

  const roleColumns: DataTableColumn<RoleRow>[] = [
    {
      key: "name",
      header: "Role Name",
      render: (r) => (
        <div>
          <div className="flex items-center gap-2">
            <p className="font-semibold text-foreground">{r.name}</p>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                r.is_system
                  ? "bg-muted text-muted-foreground"
                  : "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300"
              }`}
            >
              {r.is_system ? "Default" : "Custom"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {r.description || r.slug}
          </p>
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
          <Link
            href={`/${tenant}/admin/roles/${r.id}`}
            className="cursor-pointer rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/10"
            title="View Role Details & Assigned Users"
          >
            <Eye className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setTemplateRoleId("");
              setForm({
                name: r.name,
                portal_type: r.portal_type as
                  | "ADMIN"
                  | "COACH"
                  | "STUDENT"
                  | "PARENT",
                description: r.description ?? "",
                permission_ids: r.role_permissions.map((rp) => rp.permission_id),
                status: r.status,
              });
              setModalOpen(true);
            }}
            className="cursor-pointer rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-500/10"
            title="Edit Role & Permissions"
          >
            <Edit className="h-4 w-4" />
          </button>
          {!r.is_system && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="cursor-pointer rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
              title="Delete Custom Role"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <PortalGuard allowedPortals={["ADMIN"]} requiredPermission="admin.roles.view">
      <div className="space-y-6">
        <PageHeader
          title="Dynamic RBAC — Roles & Permissions"
          description="Create multiple custom roles under Admin, Coach (e.g. Super Coach, Sub Coach), Student, or Parent portals and configure granular permissions."
          actions={
            <Link
              href={`/${tenant}/admin/roles/users`}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-4 text-xs font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
            >
              <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Admin Users
            </Link>
          }
        />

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
          filters={
            <AppSelect
              value={portalFilter}
              onValueChange={(val) => {
                setPortalFilter(val);
                setPage(1);
              }}
              options={[
                { value: "", label: "All Portal Modules" },
                { value: "ADMIN", label: "Admin Roles" },
                { value: "COACH", label: "Coach Roles" },
                { value: "STUDENT", label: "Student Roles" },
                { value: "PARENT", label: "Parent Roles" },
              ]}
              className="w-48"
            />
          }
          actions={
            <Button
              type="button"
              onClick={() => {
                setModalMode("create");
                setEditingId(null);
                setTemplateRoleId("");
                const defaultPortal =
                  (portalFilter as "ADMIN" | "COACH" | "STUDENT" | "PARENT") ||
                  "COACH";
                setForm({
                  name: "",
                  portal_type: defaultPortal,
                  description: "",
                  permission_ids: [],
                  status: 1,
                });
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Create Custom Role
            </Button>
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

        {/* Role + Permission Matrix Modal */}
        <FormModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          mode={modalMode}
          title={modalMode === "create" ? "Create Custom Role" : "Edit Role & Permissions"}
          size="xl"
          onSubmit={(e) => {
            e.preventDefault();
            saveRoleMutation.mutate();
          }}
          isSubmitting={saveRoleMutation.isPending}
        >
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Role Name *</Label>
                <Input
                  required
                  value={form.name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="e.g. Super Coach, Sub Coach, Fee Manager"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Portal Module Scope *</Label>
                <AppSelect
                  disabled={modalMode === "edit"}
                  value={form.portal_type}
                  onValueChange={(val) => {
                    setTemplateRoleId("");
                    setForm((f) => ({
                      ...f,
                      portal_type: val as
                        | "ADMIN"
                        | "COACH"
                        | "STUDENT"
                        | "PARENT",
                      permission_ids: [],
                    }));
                  }}
                  options={[
                    { value: "ADMIN", label: "Admin Portal" },
                    { value: "COACH", label: "Coach Portal" },
                    { value: "STUDENT", label: "Student Portal" },
                    { value: "PARENT", label: "Parent Portal" },
                  ]}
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
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Description</Label>
                <Input
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="Brief summary of responsibilities and portal access"
                />
              </div>
              {modalMode === "create" && (
                <div className="space-y-1.5">
                  <Label>Copy Permissions From</Label>
                  <AppSelect
                    value={templateRoleId}
                    onValueChange={(val) => {
                      setTemplateRoleId(val);
                      const source = copySourceRoles.find((r) => r.id === val);
                      if (source) {
                        setForm((f) => ({
                          ...f,
                          permission_ids: source.role_permissions.map(
                            (rp) => rp.permission_id
                          ),
                        }));
                      }
                    }}
                    options={[
                      { value: "", label: "Start Empty" },
                      ...copySourceRoles.map((r) => ({
                        value: r.id,
                        label: `${r.name} (${r.role_permissions.length} perms)`,
                      })),
                    ]}
                  />
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <p className="text-xs font-bold uppercase text-muted-foreground">
                    Module Permissions Matrix ({form.portal_type})
                  </p>
                  <span className="rounded-full bg-indigo-500/12 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                    {form.permission_ids.length} / {scopedPermissions.length} selected
                  </span>
                </div>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      permission_ids:
                        f.permission_ids.length === scopedPermissions.length
                          ? []
                          : scopedPermissions.map((p) => p.id),
                    }))
                  }
                  className="h-auto cursor-pointer p-0 text-xs font-semibold"
                >
                  {form.permission_ids.length === scopedPermissions.length
                    ? "Clear All"
                    : "Select All"}
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {Object.entries(groupedPermissions).map(([modName, perms]) => {
                  const modPermIds = perms.map((p) => p.id);
                  const allSelected = modPermIds.every((id) =>
                    form.permission_ids.includes(id)
                  );
                  return (
                    <div
                      key={modName}
                      className="rounded-xl border border-border bg-background p-3"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-bold">{modName}</p>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              permission_ids: allSelected
                                ? f.permission_ids.filter(
                                    (id) => !modPermIds.includes(id)
                                  )
                                : Array.from(
                                    new Set([...f.permission_ids, ...modPermIds])
                                  ),
                            }))
                          }
                          className="cursor-pointer text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {allSelected ? "Clear" : "Select all"}
                        </button>
                      </div>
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
                              <Checkbox
                                checked={checked}
                                onCheckedChange={() =>
                                  setForm((f) => ({
                                    ...f,
                                    permission_ids: checked
                                      ? f.permission_ids.filter(
                                          (id) => id !== p.id
                                        )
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
                  );
                })}
              </div>
            </div>
          </div>
        </FormModal>

        <DeleteConfirmModal
          open={!!deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() =>
            deleteTarget && deleteRoleMutation.mutate(deleteTarget.id)
          }
          itemName={deleteTarget?.name}
          isDeleting={deleteRoleMutation.isPending}
        />
      </div>
    </PortalGuard>
  );
}
