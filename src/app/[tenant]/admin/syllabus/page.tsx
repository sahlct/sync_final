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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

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
          <AppSelect
            value={courseFilter}
            onValueChange={(val) => {
              setCourseFilter(val);
              setPage(1);
            }}
            options={[
              { value: "", label: "All Courses" },
              ...(coursesRes?.data ?? []).map((c) => ({
                value: c.id,
                label: c.course_name,
              })),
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
              setForm({
                ...EMPTY_FORM,
                course_id: courseFilter || coursesRes?.data?.[0]?.id || "",
              });
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Syllabus Unit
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
        title={modalMode === "create" ? "Create Syllabus Unit" : "Edit Syllabus Unit"}
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Course *</Label>
            <AppSelect
              value={form.course_id}
              onValueChange={(val) => setForm((f) => ({ ...f, course_id: val }))}
              options={[
                { value: "", label: "Select Course" },
                ...(coursesRes?.data ?? []).map((c) => ({
                  value: c.id,
                  label: c.course_name,
                })),
              ]}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Title *</Label>
              <Input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Order Index *</Label>
              <Input
                type="number"
                min={1}
                required
                value={form.order_index}
                onChange={(e) =>
                  setForm((f) => ({ ...f, order_index: Number(e.target.value) }))
                }
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Duration (mins)</Label>
              <Input
                type="number"
                min={5}
                value={form.duration_minutes}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    duration_minutes: Number(e.target.value),
                  }))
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
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Textarea
              rows={2}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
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
