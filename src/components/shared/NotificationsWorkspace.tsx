"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Plus, Trash2 } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { formatTenantDateTime } from "@/lib/timezone";

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  target_scope: string;
  target_roles: string[];
  priority: string;
  created_at: string;
  is_read?: boolean;
  sender: { full_name: string };
  course: { course_name: string } | null;
  batch: { batch_name: string } | null;
  _count?: { recipients: number };
}

export function NotificationsWorkspace() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tz = session?.tenant?.timezone ?? "UTC";
  const portalLower = session?.activePortal.toLowerCase() ?? "admin";
  const isAdmin = session?.activePortal === "ADMIN";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NotificationRow | null>(null);
  const [form, setForm] = useState({
    title: "",
    message: "",
    target_scope: "COMPANY" as "SINGLE" | "COURSE" | "BATCH" | "COMPANY",
    target_roles: ["STUDENT", "COACH", "PARENT"] as Array<
      "ADMIN" | "COACH" | "STUDENT" | "PARENT"
    >,
    course_id: "",
    batch_id: "",
    recipient_user_ids: [] as string[],
    priority: "NORMAL" as "LOW" | "NORMAL" | "HIGH" | "URGENT",
  });

  const { data: coursesRes } = useQuery({
    queryKey: ["notif", tenant, "courses"],
    enabled: isAdmin,
    queryFn: () =>
      apiRequest<Array<{ id: string; course_name: string }>>(
        `/api/tenant/${tenant}/admin/courses?limit=100`
      ),
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["notif", tenant, "batches"],
    enabled: isAdmin,
    queryFn: () =>
      apiRequest<Array<{ id: string; batch_name: string }>>(
        `/api/tenant/${tenant}/admin/batches?limit=100`
      ),
  });

  const { data: usersRes } = useQuery({
    queryKey: ["notif", tenant, "users"],
    enabled: isAdmin,
    queryFn: () =>
      apiRequest<Array<{ id: string; full_name: string; email: string }>>(
        `/api/tenant/${tenant}/chat/contacts`
      ),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["notifications", tenant, { page, limit, search }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search });
      return apiRequest<NotificationRow[]>(
        `/api/tenant/${tenant}/notifications${qs}`
      );
    },
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/notifications`, {
        method: "POST",
        body: JSON.stringify(form),
      }),
    onSuccess: async (res) => {
      toast({ title: "Notification sent", description: res.message, variant: "success" });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["notifications", tenant] });
    },
    onError: (err) => {
      toast({
        title: "Failed",
        description: err instanceof Error ? err.message : "Could not send",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/notifications/${id}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      toast({ title: "Notification deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["notifications", tenant] });
    },
  });

  const columns: DataTableColumn<NotificationRow>[] = [
    {
      key: "title",
      header: "Notification",
      render: (r) => (
        <div>
          <p className="font-semibold">
            {r.title}{" "}
            {!isAdmin && r.is_read === false && (
              <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-indigo-500" />
            )}
          </p>
          <p className="line-clamp-1 max-w-md text-xs text-muted-foreground">
            {r.message}
          </p>
        </div>
      ),
    },
    {
      key: "scope",
      header: "Target Scope",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{r.target_scope}</p>
          <p className="text-muted-foreground">
            {r.course?.course_name ||
              r.batch?.batch_name ||
              r.target_roles.join(", ")}
          </p>
        </div>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (r) => <StatusBadge value={r.priority} />,
    },
    {
      key: "date",
      header: "Sent At",
      render: (r) => (
        <span className="text-xs">{formatTenantDateTime(r.created_at, tz)}</span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Link
            href={`/${tenant}/${portalLower}/notifications/${r.id}`}
            title="View full notification"
            className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-500/10"
          >
            <Eye className="h-4 w-4" />
          </Link>
          {isAdmin && (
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
    <div>
      <PageHeader
        title="Notifications"
        description={
          isAdmin
            ? "Broadcast targeted notifications to individuals, courses, batches, or the whole academy."
            : "View announcements and alerts from your academy."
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
        actions={
          isAdmin ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Send Notification
            </button>
          ) : undefined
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
        title="Compose Notification"
        size="lg"
        onSubmit={(e) => {
          e.preventDefault();
          sendMutation.mutate();
        }}
        isSubmitting={sendMutation.isPending}
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Target Scope *</label>
              <select
                value={form.target_scope}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    target_scope: e.target.value as typeof form.target_scope,
                  }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value="COMPANY">Company-Wide</option>
                <option value="COURSE">Course-Wise</option>
                <option value="BATCH">Batch-Wise</option>
                <option value="SINGLE">Single / Selected Users</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Priority</label>
              <select
                value={form.priority}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    priority: e.target.value as typeof form.priority,
                  }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
          </div>

          {form.target_scope === "COURSE" && (
            <div className="space-y-1">
              <label className="text-xs font-medium">Select Course *</label>
              <select
                required
                value={form.course_id}
                onChange={(e) =>
                  setForm((f) => ({ ...f, course_id: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value="">Choose Course</option>
                {(coursesRes?.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.target_scope === "BATCH" && (
            <div className="space-y-1">
              <label className="text-xs font-medium">Select Batch *</label>
              <select
                required
                value={form.batch_id}
                onChange={(e) =>
                  setForm((f) => ({ ...f, batch_id: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value="">Choose Batch</option>
                {(batchesRes?.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batch_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.target_scope === "SINGLE" ? (
            <div className="space-y-1">
              <label className="text-xs font-medium">Select Users</label>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-border bg-background p-3 text-xs">
                {(usersRes?.data ?? []).map((u) => {
                  const checked = form.recipient_user_ids.includes(u.id);
                  return (
                    <label key={u.id} className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setForm((f) => ({
                            ...f,
                            recipient_user_ids: checked
                              ? f.recipient_user_ids.filter((id) => id !== u.id)
                              : [...f.recipient_user_ids, u.id],
                          }))
                        }
                      />
                      <span>
                        {u.full_name} ({u.email})
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <label className="text-xs font-medium">Recipient Roles</label>
              <div className="flex flex-wrap gap-2">
                {(["COACH", "STUDENT", "PARENT", "ADMIN"] as const).map((role) => {
                  const checked = form.target_roles.includes(role);
                  return (
                    <label
                      key={role}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setForm((f) => ({
                            ...f,
                            target_roles: checked
                              ? f.target_roles.filter((r) => r !== role)
                              : [...f.target_roles, role],
                          }))
                        }
                      />
                      {role}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium">Title *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Message *</label>
            <textarea
              required
              rows={3}
              value={form.message}
              onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
              className="w-full rounded-xl border border-border bg-background p-3 text-sm"
            />
          </div>
        </div>
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.title}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
