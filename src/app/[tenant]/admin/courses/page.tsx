"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Eye, Plus, Trash2 } from "lucide-react";
import { apiRequest, apiSubmitWithFile, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { CloudImage } from "@/components/ui/CloudImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/timezone";

interface CourseRecord {
  id: string;
  course_name: string;
  category: string;
  image: string | null;
  description: string | null;
  price: string;
  status: number;
  _count: { syllabi: number; batches: number };
}

const SPORTS_CATEGORIES = [
  "Football",
  "Cricket",
  "Basketball",
  "Badminton",
  "Tennis",
  "Swimming",
  "Athletics",
  "Volleyball",
  "Martial Arts",
  "Fitness",
];

const EMPTY_COURSE = {
  course_name: "",
  category: "Football",
  image: "",
  description: "",
  price: "0",
  status: 1,
};

export default function CoursesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_COURSE);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CourseRecord | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "courses", { page, limit, search, categoryFilter, statusFilter }],
    queryFn: async () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        category: categoryFilter,
        status: statusFilter,
      });
      return apiRequest<CourseRecord[]>(`/api/tenant/${tenant}/admin/courses${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      return apiSubmitWithFile({
        url:
          modalMode === "create"
            ? `/api/tenant/${tenant}/admin/courses`
            : `/api/tenant/${tenant}/admin/courses/${editingId}`,
        method: modalMode === "create" ? "POST" : "PUT",
        payload: form,
        file: imageFile,
        folder: "courses",
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Course created" : "Course updated",
        description: res.message,
        variant: "success",
      });
      setImageFile(null);
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "courses"] });
    },
    onError: (err) => {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Error saving course",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/courses/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Course deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "courses"] });
    },
    onError: (err) => {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete course",
        variant: "error",
      });
    },
  });

  function openCreate() {
    setModalMode("create");
    setEditingId(null);
    setForm(EMPTY_COURSE);
    setImageFile(null);
    setModalOpen(true);
  }

  function openEdit(c: CourseRecord) {
    setModalMode("edit");
    setEditingId(c.id);
    setImageFile(null);
    setForm({
      course_name: c.course_name,
      category: c.category,
      image: c.image ?? "",
      description: c.description ?? "",
      price: String(c.price),
      status: c.status,
    });
    setModalOpen(true);
  }

  const columns: DataTableColumn<CourseRecord>[] = [
    {
      key: "course",
      header: "Course / Service",
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.image ? (
            <CloudImage
              src={row.image}
              alt={row.course_name}
              width={96}
              height={96}
              className="h-10 w-10 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/12 text-xs font-bold text-indigo-600 dark:text-indigo-400">
              {row.course_name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-semibold text-foreground">{row.course_name}</p>
            <p className="line-clamp-1 max-w-xs text-xs text-muted-foreground">
              {row.description || "No description"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "category",
      header: "Sport Category",
      render: (row) => (
        <span className="rounded-lg bg-muted px-2.5 py-1 text-xs font-medium">
          {row.category}
        </span>
      ),
    },
    {
      key: "price",
      header: "Base Price",
      render: (row) => (
        <span className="font-semibold">{formatMoney(row.price, currency)}</span>
      ),
    },
    {
      key: "counts",
      header: "Syllabus / Batches",
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row._count.syllabi} units • {row._count.batches} batches
        </span>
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
        <div className="flex items-center justify-end gap-1">
          <Link
            href={`/${tenant}/admin/courses/${row.id}`}
            title="View Course & Syllabus"
            className="rounded-lg p-1.5 text-emerald-600 transition hover:bg-emerald-500/10 dark:text-emerald-400"
          >
            <Eye className="h-4 w-4" />
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => openEdit(row)}
            title="Edit Course"
            className="h-8 w-8 text-indigo-600 hover:bg-indigo-500/10 dark:text-indigo-400"
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(row)}
            title="Delete Course"
            className="h-8 w-8 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Course Management"
        description="Manage sports courses, pricing, and open any course to build its ordered syllabus."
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
        searchPlaceholder="Search courses..."
        filters={
          <div className="flex flex-wrap gap-2">
            <AppSelect
              value={categoryFilter}
              onValueChange={(val) => {
                setCategoryFilter(val);
                setPage(1);
              }}
              options={[
                { value: "", label: "All Sports" },
                ...SPORTS_CATEGORIES.map((c) => ({ value: c, label: c })),
              ]}
              className="w-40"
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
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create New Course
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
        title={modalMode === "create" ? "Create Course" : "Edit Course"}
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-4">
          <ImageUploadField
            label="Course Image"
            value={form.image}
            file={imageFile}
            onChange={(url) => setForm((f) => ({ ...f, image: url }))}
            onFileChange={setImageFile}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Course Name *</Label>
              <Input
                required
                value={form.course_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, course_name: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Sport Category *</Label>
              <AppSelect
                value={form.category}
                onValueChange={(val) => setForm((f) => ({ ...f, category: val }))}
                options={SPORTS_CATEGORIES.map((c) => ({ value: c, label: c }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Price ({currency}) *</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                required
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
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
              rows={3}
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
        itemName={deleteTarget?.course_name}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
