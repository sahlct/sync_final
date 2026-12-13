"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Eye, Plus, Trash2 } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { CloudImage } from "@/components/ui/CloudImage";

interface StudentRow {
  id: string;
  std_name: string;
  std_photo: string | null;
  dob: string | null;
  gender: string | null;
  email: string;
  contact_no: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  status: number;
  enrollments: Array<{
    batch: { id: string; batch_name: string; course: { course_name: string } };
  }>;
}

const EMPTY_STUDENT = {
  std_name: "",
  std_photo: "",
  dob: "",
  gender: "Male",
  email: "",
  contact_no: "",
  password: "",
  address: "",
  city: "",
  state: "",
  country: "",
  status: 1,
};

export default function StudentsPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_STUDENT);
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "students", { page, limit, search, statusFilter }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search, status: statusFilter });
      return apiRequest<StudentRow[]>(`/api/tenant/${tenant}/admin/students${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/students`, {
          method: "POST",
          body: JSON.stringify(form),
        });
      }
      return apiRequest(`/api/tenant/${tenant}/admin/students/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Student added" : "Student updated",
        description: res.message,
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "students"] });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not save student",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/students/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Student deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "students"] });
    },
  });

  const columns: DataTableColumn<StudentRow>[] = [
    {
      key: "student",
      header: "Athlete / Student",
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.std_photo ? (
            <CloudImage
              src={r.std_photo}
              alt={r.std_name}
              width={80}
              height={80}
              className="h-9 w-9 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/12 text-xs font-bold text-indigo-600">
              {r.std_name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-semibold">{r.std_name}</p>
            <p className="text-xs text-muted-foreground">{r.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact & City",
      render: (r) => (
        <div className="text-xs">
          <p>{r.contact_no}</p>
          <p className="text-muted-foreground">
            {[r.city, r.country].filter(Boolean).join(", ") || "-"}
          </p>
        </div>
      ),
    },
    {
      key: "batches",
      header: "Enrolled Batches",
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.enrollments.length > 0 ? (
            r.enrollments.map((e, i) => (
              <span
                key={i}
                className="rounded-lg bg-muted px-2 py-0.5 text-[11px] font-medium"
              >
                {e.batch.batch_name}
              </span>
            ))
          ) : (
            <span className="text-xs text-muted-foreground">Not enrolled</span>
          )}
        </div>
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
            href={`/${tenant}/admin/students/${r.id}`}
            title="View Student Details"
            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/10"
          >
            <Eye className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setForm({
                std_name: r.std_name,
                std_photo: r.std_photo ?? "",
                dob: r.dob ? r.dob.slice(0, 10) : "",
                gender: r.gender ?? "Male",
                email: r.email,
                contact_no: r.contact_no,
                password: "",
                address: r.address ?? "",
                city: r.city ?? "",
                state: r.state ?? "",
                country: r.country ?? "",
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
        title="Student Management"
        description="Manage student profiles, credentials, and inspect complete enrollment & fee history."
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
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
          >
            <option value="">All Status</option>
            <option value="1">Active</option>
            <option value="0">Inactive</option>
          </select>
        }
        actions={
          <button
            type="button"
            onClick={() => {
              setModalMode("create");
              setEditingId(null);
              setForm(EMPTY_STUDENT);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Add Student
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
        title={modalMode === "create" ? "Add Student" : "Edit Student"}
        size="xl"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-4">
          <ImageUploadField
            label="Student Photo"
            value={form.std_photo}
            folder="students"
            onChange={(url) => setForm((f) => ({ ...f, std_photo: url }))}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Student Name *</label>
              <input
                required
                value={form.std_name}
                onChange={(e) => setForm((f) => ({ ...f, std_name: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Contact No *</label>
              <input
                required
                value={form.contact_no}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contact_no: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Date of Birth</label>
              <input
                type="date"
                value={form.dob}
                onChange={(e) => setForm((f) => ({ ...f, dob: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Gender</label>
              <select
                value={form.gender}
                onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">
                {modalMode === "create"
                  ? "Password *"
                  : "New Password (optional)"}
              </label>
              <input
                type="password"
                required={modalMode === "create"}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium">Address</label>
              <input
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">City</label>
              <input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">State</label>
              <input
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Country</label>
              <input
                value={form.country}
                onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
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
        </div>
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.std_name}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
