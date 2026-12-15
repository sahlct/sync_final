"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Plus, Trash2 } from "lucide-react";
import { apiRequest, apiSubmitWithFile, buildQueryString } from "@/lib/api-client";
import { useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { TagInput } from "@/components/ui/TagInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocationSelector } from "@/components/ui/LocationSelector";
import { AppSelect } from "@/components/ui/select";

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
  const [imageFile, setImageFile] = useState<File | null>(null);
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
      return apiSubmitWithFile({
        url:
          modalMode === "create"
            ? `/api/tenant/${tenant}/admin/venues`
            : `/api/tenant/${tenant}/admin/venues/${editingId}`,
        method: modalMode === "create" ? "POST" : "PUT",
        payload,
        file: imageFile,
        folder: "venues",
      });
    },
    onSuccess: async () => {
      toast({
        title: modalMode === "create" ? "Venue created" : "Venue updated",
        variant: "success",
      });
      setImageFile(null);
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
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              setModalMode("edit");
              setEditingId(r.id);
              setImageFile(null);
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
          <AppSelect
            value={typeFilter}
            onValueChange={(val) => {
              setTypeFilter(val);
              setPage(1);
            }}
            options={[
              { value: "", label: "All Venue Types" },
              ...[
                "Turf",
                "School",
                "Indoor Court",
                "Stadium",
                "Swimming Pool",
                "Online",
              ].map((t) => ({ value: t, label: t })),
            ]}
            className="w-44"
          />
        }
        actions={
          <Button
            type="button"
            onClick={() => {
              setModalMode("create");
              setEditingId(null);
              setImageFile(null);
              setForm(EMPTY_VENUE);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Venue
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
            file={imageFile}
            onChange={(url) => setForm((f) => ({ ...f, image: url }))}
            onFileChange={setImageFile}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Venue Name *</Label>
              <Input
                required
                value={form.venue_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, venue_name: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Venue Type *</Label>
              <AppSelect
                value={form.venue_type}
                onValueChange={(val) =>
                  setForm((f) => ({ ...f, venue_type: val }))
                }
                options={[
                  "Turf",
                  "School",
                  "Indoor Court",
                  "Stadium",
                  "Swimming Pool",
                  "Online",
                ].map((t) => ({ value: t, label: t }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Capacity</Label>
              <Input
                type="number"
                value={form.capacity}
                onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Contact No</Label>
              <Input
                value={form.contact_no}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contact_no: e.target.value }))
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
