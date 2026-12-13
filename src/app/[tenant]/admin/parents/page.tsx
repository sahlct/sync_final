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
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/parents`, {
          method: "POST",
          body: JSON.stringify(form),
        });
      }
      return apiRequest(`/api/tenant/${tenant}/admin/parents/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Parent added" : "Parent updated",
        description: res.message,
        variant: "success",
      });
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
          <button
            type="button"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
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
          <button
            type="button"
            onClick={() => {
              setModalMode("create");
              setEditingId(null);
              setForm(EMPTY_PARENT);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Add Parent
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
            folder="parents"
            onChange={(url) => setForm((f) => ({ ...f, photo: url }))}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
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
              <label className="text-xs font-medium">DOB</label>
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
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">
                {modalMode === "create" ? "Password *" : "New Password (optional)"}
              </label>
              <input
                type="password"
                required={modalMode === "create"}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Relationship</label>
              <input
                value={form.relationship}
                onChange={(e) =>
                  setForm((f) => ({ ...f, relationship: e.target.value }))
                }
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
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium">
              Children Connection (Select Students)
            </label>
            <div className="grid max-h-48 gap-2 overflow-y-auto rounded-xl border border-border bg-background p-3 sm:grid-cols-2">
              {(studentsRes?.data ?? []).map((st) => {
                const checked = form.children_ids.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className="flex cursor-pointer items-center gap-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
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
