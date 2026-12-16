"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Eye, Plus, Trash2 } from "lucide-react";
import { apiRequest, apiSubmitWithFile, buildQueryString } from "@/lib/api-client";
import { useToast } from "@/components/providers/AppProviders";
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
import { LocationSelector } from "@/components/ui/LocationSelector";
import { AppSelect } from "@/components/ui/select";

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
  user?: {
    user_roles: Array<{
      role: { id: string; name: string; slug: string };
    }>;
  };
}

interface StudentRoleOption {
  id: string;
  name: string;
  is_system: boolean;
  role_permissions: Array<{ permission_id: string }>;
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
  role_id: "",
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
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);

  const { data: studentRolesRes } = useQuery({
    queryKey: ["admin", tenant, "student-role-options"],
    queryFn: () =>
      apiRequest<StudentRoleOption[]>(
        `/api/tenant/${tenant}/admin/roles?portal_type=STUDENT&status=1&limit=100`
      ),
  });
  const studentRoleOptions = studentRolesRes?.data ?? [];

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "students", { page, limit, search, statusFilter }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search, status: statusFilter });
      return apiRequest<StudentRow[]>(`/api/tenant/${tenant}/admin/students${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      return apiSubmitWithFile({
        url:
          modalMode === "create"
            ? `/api/tenant/${tenant}/admin/students`
            : `/api/tenant/${tenant}/admin/students/${editingId}`,
        method: modalMode === "create" ? "POST" : "PUT",
        payload: form,
        file: photoFile,
        folder: "students",
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Student added" : "Student updated",
        description: res.message,
        variant: "success",
      });
      setPhotoFile(null);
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
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-semibold">{r.std_name}</p>
              {(r.user?.user_roles ?? []).map((ur) => (
                <span
                  key={ur.role.id}
                  className="rounded-md bg-indigo-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300"
                >
                  {ur.role.name}
                </span>
              ))}
            </div>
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
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setPhotoFile(null);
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
                role_id: r.user?.user_roles?.[0]?.role?.id ?? "",
                status: r.status,
              });
              setModalOpen(true);
            }}
            className="h-8 w-8 text-indigo-600 hover:bg-indigo-500/10"
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(r)}
            className="h-8 w-8 text-rose-600 hover:bg-rose-500/10"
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
        }
        actions={
          <Button
            type="button"
            onClick={() => {
              setModalMode("create");
              setEditingId(null);
              setPhotoFile(null);
              const defaultStudentRole =
                studentRoleOptions.find((r) => r.is_system) ?? studentRoleOptions[0];
              setForm({
                ...EMPTY_STUDENT,
                role_id: defaultStudentRole?.id ?? "",
              });
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Student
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
            file={photoFile}
            onChange={(url) => setForm((f) => ({ ...f, std_photo: url }))}
            onFileChange={setPhotoFile}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Student Name *</Label>
              <Input
                required
                value={form.std_name}
                onChange={(e) => setForm((f) => ({ ...f, std_name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Email *</Label>
              <Input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Contact No *</Label>
              <Input
                required
                value={form.contact_no}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contact_no: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Date of Birth</Label>
              <Input
                type="date"
                value={form.dob}
                onChange={(e) => setForm((f) => ({ ...f, dob: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Gender</Label>
              <AppSelect
                value={form.gender}
                onValueChange={(val) => setForm((f) => ({ ...f, gender: val }))}
                options={[
                  { value: "Male", label: "Male" },
                  { value: "Female", label: "Female" },
                  { value: "Other", label: "Other" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>
                {modalMode === "create"
                  ? "Password *"
                  : "New Password (optional)"}
              </Label>
              <Input
                type="password"
                required={modalMode === "create"}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Address</Label>
              <Input
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              />
            </div>
            <LocationSelector
              className="sm:col-span-2"
              country={form.country}
              state={form.state}
              city={form.city}
              onChange={(loc) =>
                setForm((f) => ({
                  ...f,
                  country: loc.country,
                  state: loc.state,
                  city: loc.city,
                }))
              }
            />
            {studentRoleOptions.length > 1 && (
              <div className="space-y-1.5">
                <Label>Student Role</Label>
                <AppSelect
                  value={form.role_id}
                  onValueChange={(val) =>
                    setForm((f) => ({ ...f, role_id: val }))
                  }
                  options={studentRoleOptions.map((r) => ({
                    value: r.id,
                    label: `${r.name} (${r.role_permissions.length} perms)`,
                  }))}
                />
              </div>
            )}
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
