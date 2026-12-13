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
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { TagInput } from "@/components/ui/TagInput";

interface VenueRecord {
  id: string;
  venue_name: string;
  venue_type: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  capacity: number | null;
  contact_no: string | null;
  facilities: string[];
  image: string | null;
  notes: string | null;
  status: number;
  _count: { batches: number };
}

const EMPTY_VENUE = {
  venue_name: "",
  venue_type: "Turf",
  address: "",
  city: "",
  state: "",
  country: "",
  capacity: "",
  contact_no: "",
  facilities: [] as string[],
  image: "",
  notes: "",
  status: 1,
};

export default function VenuesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_VENUE);
  const [deleteTarget, setDeleteTarget] = useState<VenueRecord | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "venues", { page, limit, search, typeFilter }],
    queryFn: () => {
      const qs = buildQueryString({ page, limit, search, venue_type: typeFilter });
      return apiRequest<VenueRecord[]>(`/api/tenant/${tenant}/admin/venues${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        capacity: form.capacity ? Number(form.capacity) : null,
      };
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/venues`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      return apiRequest(`/api/tenant/${tenant}/admin/venues/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      toast({
        title: modalMode === "create" ? "Venue created" : "Venue updated",
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "venues"] });
    },
    onError: (err) => {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Error saving venue",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/venues/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Venue deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "venues"] });
    },
  });

  const columns: DataTableColumn<VenueRecord>[] = [
    {
      key: "venue_name",
      header: "Venue / Facility",
      render: (r) => (
        <div>
          <p className="font-semibold">{r.venue_name}</p>
          <p className="text-xs text-muted-foreground">
            {[r.address, r.city].filter(Boolean).join(", ") || "-"}
          </p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (r) => (
        <span className="rounded-lg bg-muted px-2.5 py-1 text-xs font-medium">
          {r.venue_type}
        </span>
      ),
    },
    {
      key: "capacity",
      header: "Capacity",
      render: (r) => <span>{r.capacity ?? "-"}</span>,
    },
    {
      key: "facilities",
      header: "Facilities",
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.facilities.slice(0, 3).map((f) => (
            <span
              key={f}
              className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[11px] text-indigo-600 dark:text-indigo-300"
            >
              {f}
            </span>
          ))}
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
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setForm({
                venue_name: r.venue_name,
                venue_type: r.venue_type,
                address: r.address ?? "",
                city: r.city ?? "",
                state: r.state ?? "",
                country: r.country ?? "",
                capacity: r.capacity ? String(r.capacity) : "",
                contact_no: r.contact_no ?? "",
                facilities: r.facilities ?? [],
                image: r.image ?? "",
                notes: r.notes ?? "",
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
        title="Venues & Facilities"
        description="Manage turfs, schools, indoor arenas, and training facilities for your batches."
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
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
          >
            <option value="">All Venue Types</option>
            {["Turf", "School", "Indoor Court", "Stadium", "Swimming Pool", "Online"].map(
              (t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              )
            )}
          </select>
        }
        actions={
          <button
            type="button"
            onClick={() => {
              setModalMode("create");
              setEditingId(null);
              setForm(EMPTY_VENUE);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Add Venue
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
        title={modalMode === "create" ? "Create Venue" : "Edit Venue"}
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-4">
          <ImageUploadField
            label="Venue Photo"
            value={form.image}
            folder="venues"
            onChange={(url) => setForm((f) => ({ ...f, image: url }))}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Venue Name *</label>
              <input
                required
                value={form.venue_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, venue_name: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Venue Type *</label>
              <select
                value={form.venue_type}
                onChange={(e) =>
                  setForm((f) => ({ ...f, venue_type: e.target.value }))
                }
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                {["Turf", "School", "Indoor Court", "Stadium", "Swimming Pool", "Online"].map(
                  (t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Capacity</label>
              <input
                type="number"
                value={form.capacity}
                onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Contact No</label>
              <input
                value={form.contact_no}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contact_no: e.target.value }))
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
            <div className="space-y-1">
              <label className="text-xs font-medium">City</label>
              <input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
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
          <TagInput
            label="Facilities (Floodlights, Parking, Locker Rooms...)"
            values={form.facilities}
            onChange={(facilities) => setForm((f) => ({ ...f, facilities }))}
          />
        </div>
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.venue_name}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
