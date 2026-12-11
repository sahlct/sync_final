"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Plus, Trash2 } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";

interface SyllabusRow {
  id: string;
  course_id: string;
  title: string;
  description: string | null;
  order_index: number;
  duration_minutes: number;
  objectives: string | null;
  materials: string | null;
  status: number;
  course: { id: string; course_name: string; category: string };
}

interface CourseOpt {
  id: string;
  course_name: string;
}

const EMPTY_FORM = {
  course_id: "",
  title: "",
  description: "",
  order_index: 1,
  duration_minutes: 60,
  objectives: "",
  materials: "",
  status: 1,
};

export default function SyllabusPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<SyllabusRow | null>(null);

  const { data: coursesRes } = useQuery({
    queryKey: ["admin", tenant, "courses-options"],
    queryFn: () =>
      apiRequest<CourseOpt[]>(`/api/tenant/${tenant}/admin/courses?limit=100`),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "syllabus", { page, limit, search, courseFilter }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search, course_id: courseFilter });
      return apiRequest<SyllabusRow[]>(`/api/tenant/${tenant}/admin/syllabus${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/syllabus`, {
          method: "POST",
          body: JSON.stringify(form),
        });
      }
      return apiRequest(`/api/tenant/${tenant}/admin/syllabus/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
    },
    onSuccess: async () => {
      toast({
        title: modalMode === "create" ? "Syllabus added" : "Syllabus updated",
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "syllabus"] });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to save syllabus",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/syllabus/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Syllabus unit deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "syllabus"] });
    },
  });

  const columns: DataTableColumn<SyllabusRow>[] = [
    {
      key: "order",
      header: "Order",
      render: (r) => <span className="font-mono font-bold">#{r.order_index}</span>,
    },
    {
      key: "course",
      header: "Course",
      render: (r) => <span className="text-xs font-medium">{r.course.course_name}</span>,
    },
    {
      key: "title",
      header: "Syllabus Unit",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.title}</p>
          <p className="line-clamp-1 max-w-xs text-xs text-muted-foreground">
            {r.description || "-"}
          </p>
        </div>
      ),
    },
    {
      key: "duration",
      header: "Duration",
      render: (r) => <span>{r.duration_minutes} mins</span>,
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
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setForm({
                course_id: r.course_id,
                title: r.title,
                description: r.description ?? "",
                order_index: r.order_index,
                duration_minutes: r.duration_minutes,
                objectives: r.objectives ?? "",
                materials: r.materials ?? "",
                status: r.status,
              });
              setModalOpen(true);
            }}
            className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-500/10"
          >
            <Edit className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(r)}
            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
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
        title="Syllabus Management"
        description="Select a course and organize its curriculum units in sequential order."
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
            value={courseFilter}
            onChange={(e) => {
              setCourseFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
          >
            <option value="">All Courses</option>
            {(coursesRes?.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.course_name}
              </option>
            ))}
          </select>
        }
        actions={
          <button
            type="button"
            onClick={() => {
              setModalMode("create");
              setEditingId(null);
              setForm({
                ...EMPTY_FORM,
                course_id: courseFilter || coursesRes?.data?.[0]?.id || "",
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Add Syllabus Unit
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
        mode={modalMode}
        title={modalMode === "create" ? "Create Syllabus Unit" : "Edit Syllabus Unit"}
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Course *</label>
            <select
              required
              value={form.course_id}
              onChange={(e) => setForm((f) => ({ ...f, course_id: e.target.value }))}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Select Course</option>
              {(coursesRes?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium">Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Order Index *</label>
              <input
                type="number"
                min={1}
                required
                value={form.order_index}
                onChange={(e) =>
                  setForm((f) => ({ ...f, order_index: Number(e.target.value) }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Duration (mins)</label>
              <input
                type="number"
                min={5}
                value={form.duration_minutes}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    duration_minutes: Number(e.target.value),
                  }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: Number(e.target.value) }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value={1}>Active (1)</option>
                <option value={0}>Inactive (0)</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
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
