"use client";

import { useState } from "react";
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
import { TagInput } from "@/components/ui/TagInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
import { formatMoney } from "@/lib/timezone";

interface CoachRow {
  id: string;
  coach_name: string;
  coach_photo: string | null;
  dob: string | null;
  gender: string | null;
  email: string;
  contact_no: string;
  address: string | null;
  city: string | null;
  category: string[];
  certifications: string[];
  languages: string[];
  specialisations: string[];
  salary_mode: "HOUR" | "DAY" | "MONTHLY" | "PER_CLASS";
  salary_amount: string;
  status: number;
  user?: {
    user_roles: Array<{
      role: { id: string; name: string; slug: string };
    }>;
  };
}

interface CoachRoleOption {
  id: string;
  name: string;
  is_system: boolean;
  role_permissions: Array<{ permission_id: string }>;
}

const EMPTY_COACH = {
  coach_name: "",
  coach_photo: "",
  dob: "",
  gender: "Male",
  email: "",
  contact_no: "",
  password: "",
  address: "",
  city: "",
  category: [] as string[],
  certifications: [] as string[],
  languages: [] as string[],
  specialisations: [] as string[],
  salary_mode: "PER_CLASS" as "HOUR" | "DAY" | "MONTHLY" | "PER_CLASS",
  salary_amount: "0",
  role_id: "",
  status: 1,
};

export default function CoachesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_COACH);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [viewTarget, setViewTarget] = useState<CoachRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CoachRow | null>(null);

  const { data: coachRolesRes } = useQuery({
    queryKey: ["admin", tenant, "coach-role-options"],
    queryFn: () =>
      apiRequest<CoachRoleOption[]>(
        `/api/tenant/${tenant}/admin/roles?portal_type=COACH&status=1&limit=100`
      ),
  });

  const coachRoleOptions = coachRolesRes?.data ?? [];

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "coaches", { page, limit, search }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search });
      return apiRequest<CoachRow[]>(`/api/tenant/${tenant}/admin/coaches${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        salary_amount: Number(form.salary_amount || 0),
      };
      return apiSubmitWithFile({
        url:
          modalMode === "create"
            ? `/api/tenant/${tenant}/admin/coaches`
            : `/api/tenant/${tenant}/admin/coaches/${editingId}`,
        method: modalMode === "create" ? "POST" : "PUT",
        payload,
        file: photoFile,
        folder: "coaches",
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Coach created" : "Coach updated",
        description: res.message,
        variant: "success",
      });
      setPhotoFile(null);
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "coaches"] });
    },
    onError: (err) => {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not save coach",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/coaches/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Coach deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "coaches"] });
    },
  });

  const columns: DataTableColumn<CoachRow>[] = [
    {
      key: "coach",
      header: "Coach",
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.coach_photo ? (
            <CloudImage
              src={r.coach_photo}
              alt={r.coach_name}
              width={80}
              height={80}
              className="h-9 w-9 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-xs font-bold text-emerald-600">
              {r.coach_name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-semibold">{r.coach_name}</p>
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
      key: "sports",
      header: "Sports & Specialisations",
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.category.map((c) => (
            <span
              key={c}
              className="rounded-lg bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
            >
              {c}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: "salary",
      header: "Compensation",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">
            {formatMoney(r.salary_amount, currency)}
          </p>
          <p className="text-muted-foreground">{r.salary_mode}</p>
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
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setViewTarget(r)}
            className="h-8 w-8 text-emerald-600 hover:bg-emerald-500/10"
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setPhotoFile(null);
              setForm({
                coach_name: r.coach_name,
                coach_photo: r.coach_photo ?? "",
                dob: r.dob ? r.dob.slice(0, 10) : "",
                gender: r.gender ?? "Male",
                email: r.email,
                contact_no: r.contact_no,
                password: "",
                address: r.address ?? "",
                city: r.city ?? "",
                category: r.category ?? [],
                certifications: r.certifications ?? [],
                languages: r.languages ?? [],
                specialisations: r.specialisations ?? [],
                salary_mode: r.salary_mode,
                salary_amount: String(r.salary_amount),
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
        title="Coaches Management"
        description="Manage coaches, certifications, languages, sports specialisations, and salary payout modes."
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
              const defaultCoachRole =
                coachRoleOptions.find((r) => r.is_system) ?? coachRoleOptions[0];
              setForm({
                ...EMPTY_COACH,
                role_id: defaultCoachRole?.id ?? "",
              });
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Coach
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
        title={modalMode === "create" ? "Add Coach" : "Edit Coach"}
        size="xl"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-4">
          <ImageUploadField
            label="Coach Photo"
            value={form.coach_photo}
            file={photoFile}
            onChange={(url) => setForm((f) => ({ ...f, coach_photo: url }))}
            onFileChange={setPhotoFile}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Coach Name *</Label>
              <Input
                required
                value={form.coach_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, coach_name: e.target.value }))
                }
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
                  { value: "Male", label: "Male" },
                  { value: "Female", label: "Female" },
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
              <Label>City</Label>
              <Input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Salary Mode</Label>
              <AppSelect
                value={form.salary_mode}
                onValueChange={(val) =>
                  setForm((f) => ({
                    ...f,
                    salary_mode: val as CoachRow["salary_mode"],
                  }))
                }
                options={[
                  { value: "PER_CLASS", label: "Per Class" },
                  { value: "HOUR", label: "Hourly" },
                  { value: "DAY", label: "Daily" },
                  { value: "MONTHLY", label: "Monthly" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Salary Amount ({currency})</Label>
              <Input
                type="number"
                step="0.01"
                value={form.salary_amount}
                onChange={(e) =>
                  setForm((f) => ({ ...f, salary_amount: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Coach Role (RBAC Permissions)</Label>
              <AppSelect
                value={form.role_id}
                onValueChange={(val) => setForm((f) => ({ ...f, role_id: val }))}
                options={[
                  ...(coachRoleOptions.length === 0
                    ? [{ value: "", label: "Default Coach Role" }]
                    : coachRoleOptions.map((r) => ({
                        value: r.id,
                        label: `${r.name} (${r.role_permissions.length} perms)`,
                      }))),
                ]}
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

          <div className="grid gap-4 sm:grid-cols-2">
            <TagInput
              label="Sports Categories (e.g. Football, Cricket)"
              values={form.category}
              onChange={(category) => setForm((f) => ({ ...f, category }))}
            />
            <TagInput
              label="Certifications (Multiple)"
              values={form.certifications}
              onChange={(certifications) => setForm((f) => ({ ...f, certifications }))}
            />
            <TagInput
              label="Languages (Multiple)"
              values={form.languages}
              onChange={(languages) => setForm((f) => ({ ...f, languages }))}
            />
            <TagInput
              label="Specialisations (Multiple)"
              values={form.specialisations}
              onChange={(specialisations) =>
                setForm((f) => ({ ...f, specialisations }))
              }
            />
          </div>
        </div>
      </FormModal>

      <FormModal
        open={!!viewTarget}
        onClose={() => setViewTarget(null)}
        mode="view"
        title={viewTarget?.coach_name ?? "Coach Profile"}
        hideFooter
      >
        {viewTarget && (
          <div className="space-y-3 text-sm">
            <p>
              <strong>Email:</strong> {viewTarget.email} |{" "}
              <strong>Phone:</strong> {viewTarget.contact_no}
            </p>
            <p>
              <strong>Salary:</strong>{" "}
              {formatMoney(viewTarget.salary_amount, currency)} (
              {viewTarget.salary_mode})
            </p>
            <p>
              <strong>Certifications:</strong>{" "}
              {viewTarget.certifications.join(", ") || "-"}
            </p>
            <p>
              <strong>Languages:</strong> {viewTarget.languages.join(", ") || "-"}
            </p>
            <p>
              <strong>Specialisations:</strong>{" "}
              {viewTarget.specialisations.join(", ") || "-"}
            </p>
          </div>
        )}
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.coach_name}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
