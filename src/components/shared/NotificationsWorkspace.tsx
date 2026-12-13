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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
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
            <div className="space-y-1.5">
              <Label>Target Scope *</Label>
              <AppSelect
                value={form.target_scope}
                onValueChange={(val) =>
                  setForm((f) => ({
                    ...f,
                    target_scope: val as typeof form.target_scope,
                  }))
                }
                options={[
                  { value: "COMPANY", label: "Company-Wide" },
                  { value: "COURSE", label: "Course-Wise" },
                  { value: "BATCH", label: "Batch-Wise" },
                  { value: "SINGLE", label: "Single / Selected Users" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Priority</Label>
              <AppSelect
                value={form.priority}
                onValueChange={(val) =>
                  setForm((f) => ({
                    ...f,
                    priority: val as typeof form.priority,
                  }))
                }
                options={[
                  { value: "LOW", label: "LOW" },
                  { value: "NORMAL", label: "NORMAL" },
                  { value: "HIGH", label: "HIGH" },
                  { value: "URGENT", label: "URGENT" },
                ]}
              />
            </div>
          </div>

          {form.target_scope === "COURSE" && (
            <div className="space-y-1.5">
              <Label>Select Course *</Label>
              <AppSelect
                value={form.course_id}
                onValueChange={(val) =>
                  setForm((f) => ({ ...f, course_id: val }))
                }
                options={[
                  { value: "", label: "Choose Course" },
                  ...(coursesRes?.data ?? []).map((c) => ({
                    value: c.id,
                    label: c.course_name,
                  })),
                ]}
              />
            </div>
          )}

          {form.target_scope === "BATCH" && (
            <div className="space-y-1.5">
              <Label>Select Batch *</Label>
              <AppSelect
                value={form.batch_id}
                onValueChange={(val) =>
                  setForm((f) => ({ ...f, batch_id: val }))
                }
                options={[
                  { value: "", label: "Choose Batch" },
                  ...(batchesRes?.data ?? []).map((b) => ({
                    value: b.id,
                    label: b.batch_name,
                  })),
                ]}
              />
            </div>
          )}

          {form.target_scope === "SINGLE" ? (
            <div className="space-y-1.5">
              <Label>Select Users</Label>
              <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-xl border border-input bg-background p-3 text-xs">
                {(usersRes?.data ?? []).map((u) => {
                  const checked = form.recipient_user_ids.includes(u.id);
                  return (
                    <label key={u.id} className="flex cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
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
            <div className="space-y-1.5">
              <Label>Recipient Roles</Label>
              <div className="flex flex-wrap gap-2">
                {(["COACH", "STUDENT", "PARENT", "ADMIN"] as const).map((role) => {
                  const checked = form.target_roles.includes(role);
                  return (
                    <label
                      key={role}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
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

          <div className="space-y-1.5">
            <Label>Title *</Label>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Message *</Label>
            <Textarea
              required
              rows={3}
              value={form.message}
              onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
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
