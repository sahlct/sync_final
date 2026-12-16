"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { PortalType } from "@prisma/client";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatsCard } from "@/components/ui/StatsCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { PortalGuard } from "@/components/ui/PortalGuard";
import { formatTenantDateTime } from "@/lib/timezone";

interface RoleUserItem {
  id: string;
  user_id: string;
  created_at: string;
  user: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    avatar: string | null;
    status: number;
    last_login_at: string | null;
    created_at: string;
    coach: { id: string } | null;
    student: { id: string } | null;
    parent: { id: string } | null;
  };
}

interface RoleDetailData {
  id: string;
  name: string;
  slug: string;
  portal_type: PortalType;
  is_system: boolean;
  description: string | null;
  status: number;
  role_permissions: Array<{
    permission_id: string;
    permission: {
      id: string;
      module_code: string;
      module_name: string;
      action: string;
      code: string;
      portal_scope: string;
    };
  }>;
  user_roles: RoleUserItem[];
}

export default function RoleDetailPage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const { data: role, isLoading } = useQuery({
    queryKey: ["admin", tenant, "role-detail", id],
    queryFn: async () => {
      const res = await apiRequest<RoleDetailData>(
        `/api/tenant/${tenant}/admin/roles/${id}`
      );
      return res.data;
    },
  });

  if (isLoading || !role) {
    return (
      <PortalGuard allowedPortals={["ADMIN"]} requiredPermission="admin.roles.view">
        <div className="flex min-h-[40vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
        </div>
      </PortalGuard>
    );
  }

  const assignedUsers = role.user_roles ?? [];
  const filteredUsers = assignedUsers.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.user.full_name.toLowerCase().includes(q) ||
      item.user.email.toLowerCase().includes(q) ||
      (item.user.phone ?? "").toLowerCase().includes(q)
    );
  });
  const totalUsers = filteredUsers.length;
  const totalPages = Math.max(1, Math.ceil(totalUsers / limit));
  const pagedUsers = filteredUsers.slice((page - 1) * limit, page * limit);

  const activeUsersCount = assignedUsers.filter((u) => u.user.status === 1).length;

  const groupedPermissions = role.role_permissions.reduce<
    Record<string, RoleDetailData["role_permissions"][number]["permission"][]>
  >((acc, rp) => {
    const key = rp.permission.module_name;
    acc[key] = acc[key] ?? [];
    acc[key].push(rp.permission);
    return acc;
  }, {});

  const userColumns: DataTableColumn<RoleUserItem>[] = [
    {
      key: "user",
      header: "User",
      render: (r) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-xs font-bold text-indigo-600 dark:text-indigo-300">
            {r.user.full_name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{r.user.full_name}</p>
            <p className="truncate text-xs text-muted-foreground">{r.user.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "phone",
      header: "Contact No",
      render: (r) => <span className="text-xs">{r.user.phone || "-"}</span>,
    },
    {
      key: "last_login",
      header: "Last Login",
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {formatTenantDateTime(r.user.last_login_at, tz)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge value={r.user.status} />,
    },
    {
      key: "profile",
      header: "Directory Link",
      className: "text-right",
      render: (r) => {
        if (role.portal_type === "ADMIN") {
          return (
            <Link
              href={`/${tenant}/admin/roles/users`}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
            >
              Admin Users <ExternalLink className="h-3 w-3" />
            </Link>
          );
        }
        if (role.portal_type === "COACH" && r.user.coach) {
          return (
            <Link
              href={`/${tenant}/admin/coaches`}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
            >
              Coaches <ExternalLink className="h-3 w-3" />
            </Link>
          );
        }
        if (role.portal_type === "STUDENT" && r.user.student) {
          return (
            <Link
              href={`/${tenant}/admin/students/${r.user.student.id}`}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
            >
              Student Profile <ExternalLink className="h-3 w-3" />
            </Link>
          );
        }
        if (role.portal_type === "PARENT" && r.user.parent) {
          return (
            <Link
              href={`/${tenant}/admin/parents/${r.user.parent.id}`}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
            >
              Parent Profile <ExternalLink className="h-3 w-3" />
            </Link>
          );
        }
        return <span className="text-xs text-muted-foreground">-</span>;
      },
    },
  ];

  return (
    <PortalGuard allowedPortals={["ADMIN"]} requiredPermission="admin.roles.view">
      <div className="space-y-6">
        <PageHeader
          title={role.name}
          description={role.description || `Slug: ${role.slug}`}
          backHref={`/${tenant}/admin/roles`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={role.portal_type} />
              <StatusBadge value={role.status} />
            </div>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatsCard
            title="Assigned Users"
            value={assignedUsers.length}
            icon={<Users className="h-5 w-5" />}
            accent="indigo"
          />
          <StatsCard
            title="Active Users"
            value={activeUsersCount}
            icon={<CheckCircle2 className="h-5 w-5" />}
            accent="emerald"
          />
          <StatsCard
            title="Granted Permissions"
            value={role.role_permissions.length}
            icon={<KeyRound className="h-5 w-5" />}
            accent="amber"
          />
          <StatsCard
            title="Role Type"
            value={role.is_system ? "Default" : "Custom"}
            icon={<ShieldCheck className="h-5 w-5" />}
            accent="indigo"
          />
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Users Assigned to {role.name} ({assignedUsers.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                All academy accounts currently holding the {role.name} ({role.portal_type}) role.
              </p>
            </div>
            {role.portal_type === "ADMIN" && (
              <Link
                href={`/${tenant}/admin/roles/users`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Manage Admin Users
              </Link>
            )}
          </div>

          <DataTable
            columns={userColumns}
            data={pagedUsers}
            rowKey={(r) => r.id}
            search={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            emptyTitle="No users assigned to this role"
            emptyDescription={`Assign users to "${role.name}" from ${
              role.portal_type === "ADMIN"
                ? "Create Users"
                : `${role.portal_type.charAt(0) + role.portal_type.slice(1).toLowerCase()} Management`
            }.`}
            page={page}
            limit={limit}
            total={totalUsers}
            totalPages={totalPages}
            onPageChange={setPage}
            onLimitChange={(n) => {
              setLimit(n);
              setPage(1);
            }}
          />
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Granted Module Permissions ({role.role_permissions.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Permissions enforced across API routes and navigation for users signed in with {role.name}.
              </p>
            </div>
          </div>

          {role.role_permissions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No permissions are currently granted to this role.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(groupedPermissions).map(([modName, perms]) => (
                <div
                  key={modName}
                  className="rounded-xl border border-border bg-background p-3.5"
                >
                  <p className="mb-2 text-xs font-bold text-foreground">{modName}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {perms.map((p) => (
                      <span
                        key={p.id}
                        className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold capitalize text-indigo-700 dark:text-indigo-300"
                      >
                        {p.action}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PortalGuard>
  );
}
