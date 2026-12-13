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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";

interface ParentRow {
  id: string;
  name: string;
  photo: string | null;
  dob: string | null;
  gender: string | null;
  email: string;
  contact_no: string;
  address: string | null;
  status: number;
  children_links: Array<{
    relationship: string;
    student: { id: string; std_name: string; email: string };
  }>;
}

const EMPTY_PARENT = {
  name: "",
  photo: "",
  dob: "",
  gender: "Female",
  email: "",
  contact_no: "",
  password: "",
  address: "",
  children_ids: [] as string[],
  relationship: "Parent",
  status: 1,
};

export default function ParentsPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_PARENT);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ParentRow | null>(null);

  const { data: studentsRes } = useQuery({
    queryKey: ["admin", tenant, "parents-students-opt"],
    queryFn: () =>
      apiRequest<Array<{ id: string; std_name: string; email: string }>>(
        `/api/tenant/${tenant}/admin/students?limit=200`
      ),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "parents", { page, limit, search }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search });
      return apiRequest<ParentRow[]>(`/api/tenant/${tenant}/admin/parents${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      return apiSubmitWithFile({
        url:
          modalMode === "create"
            ? `/api/tenant/${tenant}/admin/parents`
            : `/api/tenant/${tenant}/admin/parents/${editingId}`,
        method: modalMode === "create" ? "POST" : "PUT",
        payload: form,
        file: photoFile,
        folder: "parents",
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Parent added" : "Parent updated",
        description: res.message,
        variant: "success",
      });
      setPhotoFile(null);
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "parents"] });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not save parent",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/parents/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Parent deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "parents"] });
    },
  });

  const columns: DataTableColumn<ParentRow>[] = [
    {
      key: "parent",
      header: "Parent",
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.photo ? (
            <CloudImage
              src={r.photo}
              alt={r.name}
              width={80}
              height={80}
              className="h-9 w-9 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-xs font-bold text-amber-600">
              {r.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-semibold">{r.name}</p>
            <p className="text-xs text-muted-foreground">{r.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      render: (r) => <span className="text-xs">{r.contact_no}</span>,
    },
    {
      key: "children",
      header: "Connected Students",
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.children_links.map((c, idx) => (
            <span
              key={idx}
              className="rounded-lg bg-muted px-2 py-0.5 text-[11px] font-medium"
            >
              {c.student.std_name}
            </span>
          ))}
          {r.children_links.length === 0 && (
            <span className="text-xs text-muted-foreground">None linked</span>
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
            href={`/${tenant}/admin/parents/${r.id}`}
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
                name: r.name,
                photo: r.photo ?? "",
                dob: r.dob ? r.dob.slice(0, 10) : "",
                gender: r.gender ?? "Female",
                email: r.email,
                contact_no: r.contact_no,
                password: "",
                address: r.address ?? "",
                children_ids: r.children_links.map((c) => c.student.id),
                relationship: r.children_links[0]?.relationship ?? "Parent",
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
        title="Parents Management"
        description="Manage parent accounts, children connections, and view linked student records."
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
          <Button
            type="button"
            onClick={() => {
              setModalMode("create");
              setEditingId(null);
              setPhotoFile(null);
              setForm(EMPTY_PARENT);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Parent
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
        title={modalMode === "create" ? "Add Parent" : "Edit Parent"}
        size="xl"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-4">
          <ImageUploadField
            label="Parent Photo"
            value={form.photo}
            file={photoFile}
            onChange={(url) => setForm((f) => ({ ...f, photo: url }))}
            onFileChange={setPhotoFile}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Name *</Label>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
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
              <Label>DOB</Label>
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
                  { value: "Female", label: "Female" },
                  { value: "Male", label: "Male" },
                  { value: "Other", label: "Other" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>
                {modalMode === "create" ? "Password *" : "New Password (optional)"}
              </Label>
              <Input
                type="password"
                required={modalMode === "create"}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Relationship</Label>
              <Input
                value={form.relationship}
                onChange={(e) =>
                  setForm((f) => ({ ...f, relationship: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Address</Label>
              <Input
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="block">
              Children Connection (Select Students)
            </Label>
            <div className="grid max-h-48 gap-2 overflow-y-auto rounded-xl border border-input bg-background p-3 sm:grid-cols-2">
              {(studentsRes?.data ?? []).map((st) => {
                const checked = form.children_ids.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className="flex cursor-pointer items-center gap-2 text-xs"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() =>
                        setForm((f) => ({
                          ...f,
                          children_ids: checked
                            ? f.children_ids.filter((id) => id !== st.id)
                            : [...f.children_ids, st.id],
                        }))
                      }
                    />
                    <span className="font-medium">{st.std_name}</span>
                    <span className="text-muted-foreground">({st.email})</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.name}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
