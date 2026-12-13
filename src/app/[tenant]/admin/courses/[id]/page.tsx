"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Loader2, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { CloudImage } from "@/components/ui/CloudImage";
import { formatMoney } from "@/lib/timezone";

interface SyllabusItem {
  id: string;
  title: string;
  description: string | null;
  order_index: number;
  duration_minutes: number;
  objectives: string | null;
  materials: string | null;
  status: number;
}

interface CourseDetail {
  id: string;
  course_name: string;
  category: string;
  image: string | null;
  description: string | null;
  price: string;
  status: number;
  syllabi: SyllabusItem[];
  batches: Array<{
    id: string;
    batch_name: string;
    batch_type: string;
    strength: number;
    venue: { venue_name: string } | null;
    _count: { enrollments: number };
  }>;
}

const EMPTY_SYLLABUS = {
  title: "",
  description: "",
  order_index: 1,
  duration_minutes: 60,
  objectives: "",
  materials: "",
  status: 1,
};

export default function CourseDetailPage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const currency = session?.tenant?.currency ?? "USD";

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_SYLLABUS);
  const [deleteTarget, setDeleteTarget] = useState<SyllabusItem | null>(null);

  const { data: course, isLoading } = useQuery({
    queryKey: ["admin", tenant, "course-detail", id],
    queryFn: async () => {
      const res = await apiRequest<CourseDetail>(
        `/api/tenant/${tenant}/admin/courses/${id}`
      );
      return res.data;
    },
  });

  const saveSyllabus = useMutation({
    mutationFn: async () => {
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/syllabus`, {
          method: "POST",
          body: JSON.stringify({ ...form, course_id: id }),
        });
      }
      return apiRequest(`/api/tenant/${tenant}/admin/syllabus/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
    },
    onSuccess: async () => {
      toast({
        title: modalMode === "create" ? "Syllabus unit added" : "Syllabus updated",
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "course-detail", id],
      });
    },
    onError: (err) => {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Error saving syllabus",
        variant: "error",
      });
    },
  });

  const deleteSyllabus = useMutation({
    mutationFn: async (sid: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/syllabus/${sid}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      toast({ title: "Syllabus unit deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({
        queryKey: ["admin", tenant, "course-detail", id],
      });
    },
  });

  if (isLoading || !course) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={course.course_name}
        description={`${course.category} • Base Price: ${formatMoney(course.price, currency)}`}
        backHref={`/${tenant}/admin/courses`}
        actions={
          <button
            type="button"
            onClick={() => {
              setModalMode("create");
              setEditingId(null);
              setForm({
                ...EMPTY_SYLLABUS,
                order_index: course.syllabi.length + 1,
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Add Syllabus Unit
          </button>
        }
      />

      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {course.image && (
            <CloudImage
              src={course.image}
              alt={course.course_name}
              width={200}
              height={200}
              className="h-24 w-24 rounded-2xl object-cover"
            />
          )}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={course.status} />
              <span className="rounded-lg bg-muted px-2.5 py-0.5 text-xs font-medium">
                {course.category}
              </span>
              <span className="text-xs text-muted-foreground">
                {course.batches.length} Active Batches
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {course.description || "No description provided."}
            </p>
          </div>
        </div>
      </div>

      {/* Ordered Syllabus Section */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <h2 className="mb-4 text-base font-bold">
          Course Syllabus ({course.syllabi.length} Units)
        </h2>
        {course.syllabi.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No syllabus units created yet. Add your first ordered lesson unit above.
          </p>
        ) : (
          <div className="space-y-3">
            {course.syllabi.map((unit) => (
              <div
                key={unit.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/12 font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    #{unit.order_index}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {unit.title}{" "}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        ({unit.duration_minutes} min)
                      </span>
                    </p>
                    {unit.description && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {unit.description}
                      </p>
                    )}
                    {unit.objectives && (
                      <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                        Objectives: {unit.objectives}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 self-end sm:self-center">
                  <StatusBadge value={unit.status} />
                  <button
                    type="button"
                    onClick={() => {
                      setModalMode("edit");
                      setEditingId(unit.id);
                      setForm({
                        title: unit.title,
                        description: unit.description ?? "",
                        order_index: unit.order_index,
                        duration_minutes: unit.duration_minutes,
                        objectives: unit.objectives ?? "",
                        materials: unit.materials ?? "",
                        status: unit.status,
                      });
                      setModalOpen(true);
                    }}
                    className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-500/10"
                  >
                    <Edit className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(unit)}
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        mode={modalMode}
        title={modalMode === "create" ? "Add Syllabus Unit" : "Edit Syllabus Unit"}
        onSubmit={(e) => {
          e.preventDefault();
          saveSyllabus.mutate();
        }}
        isSubmitting={saveSyllabus.isPending}
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium">Unit Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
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
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Duration (minutes)</label>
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
          <div className="space-y-1">
            <label className="text-xs font-medium">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              className="w-full rounded-xl border border-border bg-background p-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Learning Objectives</label>
            <input
              value={form.objectives}
              onChange={(e) =>
                setForm((f) => ({ ...f, objectives: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Equipment / Materials</label>
            <input
              value={form.materials}
              onChange={(e) =>
                setForm((f) => ({ ...f, materials: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteSyllabus.mutate(deleteTarget.id)}
        itemName={deleteTarget?.title}
        isDeleting={deleteSyllabus.isPending}
      />
    </div>
  );
}
