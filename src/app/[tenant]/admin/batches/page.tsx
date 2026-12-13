"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Eye, Plus, Trash2, UserPlus, X } from "lucide-react";
import { apiRequest, buildQueryString } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { DeleteConfirmModal } from "@/components/ui/DeleteConfirmModal";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { formatMoney } from "@/lib/timezone";

interface PatternTimeRow {
  pattern: string;
  day: string;
  start_time: string;
  end_time: string;
  duration: number;
}

interface BatchRecord {
  id: string;
  batch_name: string;
  course_id: string;
  venue_id: string | null;
  batch_type: "GROUP" | "SINGLE";
  skill_level: string | null;
  age_group: string | null;
  visibility: "PUBLIC" | "PRIVATE";
  strength: number;
  description: string | null;
  batch_image: string | null;
  start_date: string | null;
  end_date: string | null;
  class_count: number;
  duration: number;
  class_pattern: string[];
  pattern_times: PatternTimeRow[] | null;
  overall_price: string;
  offer_price: string | null;
  fee_plans: {
    single?: {
      enabled?: boolean;
      price?: number;
      discount_type?: "PERCENTAGE" | "FIXED";
      discount_value?: number;
    };
    installment?: {
      enabled?: boolean;
      price?: number;
      count?: number;
      frequency?: string;
    };
    subscription?: {
      enabled?: boolean;
      price?: number;
      interval?: string;
    };
  } | null;
  allowed_payment_methods: string[];
  payment_gateways: {
    concerto_vegaah?: { enabled?: boolean; label?: string };
    stripeconnect?: { enabled?: boolean; label?: string };
    zumrails?: { enabled?: boolean; label?: string };
  } | null;
  status: number;
  course: { id: string; course_name: string; category: string };
  venue: { id: string; venue_name: string; venue_type: string } | null;
  batch_coaches: Array<{ coach_id: string; coach: { id: string; coach_name: string } }>;
  _count: { enrollments: number; class_schedules: number };
}

const DEFAULT_FEE_PLANS = {
  single: {
    enabled: true,
    price: 0,
    discount_type: "FIXED" as "PERCENTAGE" | "FIXED",
    discount_value: 0,
  },
  installment: { enabled: false, price: 0, count: 2, frequency: "MONTHLY" },
  subscription: { enabled: false, price: 0, interval: "MONTHLY" },
};

const DEFAULT_GATEWAYS = {
  concerto_vegaah: { enabled: false, label: "Concerto Vegaah (UPI)" },
  stripeconnect: { enabled: true, label: "Stripe Connect (Global Card)" },
  zumrails: { enabled: false, label: "ZumRails (Canada EmailMoney)" },
};

const EMPTY_BATCH = {
  batch_name: "",
  course_id: "",
  batch_type: "GROUP" as "GROUP" | "SINGLE",
  skill_level: "BEGINNER",
  age_group: "All Ages",
  visibility: "PUBLIC" as "PUBLIC" | "PRIVATE",
  strength: 15,
  description: "",
  batch_image: "",
  start_date: "",
  end_date: "",
  class_count: 12,
  duration: 60,
  class_pattern: ["weekly"] as string[],
  pattern_times: [
    { pattern: "weekly", day: "Monday", start_time: "07:00", end_time: "08:00", duration: 60 },
  ] as PatternTimeRow[],
  auto_generate_schedules: true,
  coach_ids: [] as string[],
  venue_id: "",
  overall_price: "0",
  offer_price: "",
  fee_plans: DEFAULT_FEE_PLANS,
  allowed_payment_methods: ["cash"] as string[],
  payment_gateways: DEFAULT_GATEWAYS,
  status: 1,
};

export default function BatchesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const currency = session?.tenant?.currency ?? "USD";

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState(1);
  const [form, setForm] = useState(EMPTY_BATCH);
  const [deleteTarget, setDeleteTarget] = useState<BatchRecord | null>(null);

  // Single-batch sell modal state
  const [sellTarget, setSellTarget] = useState<BatchRecord | null>(null);
  const [sellForm, setSellForm] = useState({
    student_id: "",
    batch_name: "",
    coach_ids: [] as string[],
    venue_id: "",
    start_date: "",
    end_date: "",
    class_count: 10,
    duration: 60,
    overall_price: "0",
    offer_price: "",
    fee_plan: "single",
    allowed_payment_methods: ["cash"] as string[],
    pattern_times: [
      { pattern: "weekly", day: "Tuesday", start_time: "17:00", end_time: "18:00", duration: 60 },
    ] as PatternTimeRow[],
  });

  const { data: coursesRes } = useQuery({
    queryKey: ["admin", tenant, "courses-opt"],
    queryFn: () =>
      apiRequest<Array<{ id: string; course_name: string }>>(
        `/api/tenant/${tenant}/admin/courses?limit=100`
      ),
  });

  const { data: coachesRes } = useQuery({
    queryKey: ["admin", tenant, "coaches-opt"],
    queryFn: () =>
      apiRequest<Array<{ id: string; coach_name: string }>>(
        `/api/tenant/${tenant}/admin/coaches?limit=100`
      ),
  });

  const { data: venuesRes } = useQuery({
    queryKey: ["admin", tenant, "venues-opt"],
    queryFn: () =>
      apiRequest<Array<{ id: string; venue_name: string; venue_type: string }>>(
        `/api/tenant/${tenant}/admin/venues?limit=100`
      ),
  });

  const { data: studentsRes } = useQuery({
    queryKey: ["admin", tenant, "students-opt"],
    queryFn: () =>
      apiRequest<Array<{ id: string; std_name: string; email: string }>>(
        `/api/tenant/${tenant}/admin/students?limit=100`
      ),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["admin", tenant, "batches", { page, limit, search, courseFilter, typeFilter }],
    queryFn: () => {
      const qs = buildQueryString({
        page,
        limit,
        search,
        course_id: courseFilter,
        batch_type: typeFilter,
      });
      return apiRequest<BatchRecord[]>(`/api/tenant/${tenant}/admin/batches${qs}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        strength: form.batch_type === "SINGLE" ? 1 : Number(form.strength),
        overall_price: Number(form.overall_price || 0),
        offer_price: form.offer_price ? Number(form.offer_price) : null,
      };
      if (modalMode === "create") {
        return apiRequest(`/api/tenant/${tenant}/admin/batches`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      return apiRequest(`/api/tenant/${tenant}/admin/batches/${editingId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Batch created" : "Batch updated",
        description: res.message,
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "batches"] });
    },
    onError: (err) => {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Could not save batch",
        variant: "error",
      });
    },
  });

  const sellMutation = useMutation({
    mutationFn: async () => {
      if (!sellTarget) return;
      return apiRequest(
        `/api/tenant/${tenant}/admin/batches/${sellTarget.id}/sell-single`,
        {
          method: "POST",
          body: JSON.stringify({
            ...sellForm,
            overall_price: Number(sellForm.overall_price || 0),
            offer_price: sellForm.offer_price ? Number(sellForm.offer_price) : null,
          }),
        }
      );
    },
    onSuccess: async (res) => {
      toast({
        title: "Custom 1-on-1 batch sold",
        description: res?.message,
        variant: "success",
      });
      setSellTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "batches"] });
    },
    onError: (err) => {
      toast({
        title: "Failed",
        description: err instanceof Error ? err.message : "Error creating 1-on-1 batch",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) =>
      apiRequest(`/api/tenant/${tenant}/admin/batches/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Batch deleted", variant: "success" });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", tenant, "batches"] });
    },
  });

  function openCreate() {
    setModalMode("create");
    setEditingId(null);
    setActiveSection(1);
    setForm({
      ...EMPTY_BATCH,
      course_id: coursesRes?.data?.[0]?.id ?? "",
      venue_id: venuesRes?.data?.[0]?.id ?? "",
    });
    setModalOpen(true);
  }

  function openEdit(b: BatchRecord) {
    setModalMode("edit");
    setEditingId(b.id);
    setActiveSection(1);
    setForm({
      batch_name: b.batch_name,
      course_id: b.course_id,
      batch_type: b.batch_type,
      skill_level: b.skill_level ?? "BEGINNER",
      age_group: b.age_group ?? "",
      visibility: b.visibility,
      strength: b.strength,
      description: b.description ?? "",
      batch_image: b.batch_image ?? "",
      start_date: b.start_date ? b.start_date.slice(0, 10) : "",
      end_date: b.end_date ? b.end_date.slice(0, 10) : "",
      class_count: b.class_count,
      duration: b.duration,
      class_pattern: b.class_pattern?.length ? b.class_pattern : ["weekly"],
      pattern_times: Array.isArray(b.pattern_times) ? b.pattern_times : [],
      auto_generate_schedules: false,
      coach_ids: b.batch_coaches.map((bc) => bc.coach_id),
      venue_id: b.venue_id ?? "",
      overall_price: String(b.overall_price ?? 0),
      offer_price: b.offer_price ? String(b.offer_price) : "",
      fee_plans: {
        single: { ...DEFAULT_FEE_PLANS.single, ...b.fee_plans?.single },
        installment: { ...DEFAULT_FEE_PLANS.installment, ...b.fee_plans?.installment },
        subscription: { ...DEFAULT_FEE_PLANS.subscription, ...b.fee_plans?.subscription },
      },
      allowed_payment_methods: b.allowed_payment_methods?.length
        ? b.allowed_payment_methods
        : ["cash"],
      payment_gateways: {
        concerto_vegaah: {
          ...DEFAULT_GATEWAYS.concerto_vegaah,
          ...b.payment_gateways?.concerto_vegaah,
        },
        stripeconnect: {
          ...DEFAULT_GATEWAYS.stripeconnect,
          ...b.payment_gateways?.stripeconnect,
        },
        zumrails: { ...DEFAULT_GATEWAYS.zumrails, ...b.payment_gateways?.zumrails },
      },
      status: b.status,
    });
    setModalOpen(true);
  }

  function toggleArrayVal(list: string[], val: string): string[] {
    return list.includes(val) ? list.filter((i) => i !== val) : [...list, val];
  }

  const columns: DataTableColumn<BatchRecord>[] = [
    {
      key: "batch",
      header: "Batch & Course",
      render: (r) => (
        <div>
          <p className="font-semibold text-foreground">{r.batch_name}</p>
          <p className="text-xs text-muted-foreground">
            {r.course.course_name} ({r.course.category})
          </p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type & Strength",
      render: (r) => (
        <div className="space-y-1">
          <StatusBadge value={r.batch_type} />
          <p className="text-xs text-muted-foreground">
            {r._count.enrollments} / {r.strength} seats
          </p>
        </div>
      ),
    },
    {
      key: "coaches_venue",
      header: "Coaches & Venue",
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">
            {r.batch_coaches.map((c) => c.coach.coach_name).join(", ") || "Unassigned"}
          </p>
          <p className="text-muted-foreground">{r.venue?.venue_name ?? "No venue"}</p>
        </div>
      ),
    },
    {
      key: "fee",
      header: "Fee Setup",
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">
            {formatMoney(r.offer_price ?? r.overall_price, currency)}
          </p>
          {r.offer_price && (
            <p className="text-muted-foreground line-through">
              {formatMoney(r.overall_price, currency)}
            </p>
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
        <div className="flex items-center justify-end gap-1">
          {r.batch_type === "SINGLE" && (
            <button
              type="button"
              onClick={() => {
                setSellTarget(r);
                setSellForm({
                  student_id: studentsRes?.data?.[0]?.id ?? "",
                  batch_name: `${r.batch_name} — Private`,
                  coach_ids: r.batch_coaches.map((c) => c.coach_id),
                  venue_id: r.venue_id ?? "",
                  start_date: r.start_date ? r.start_date.slice(0, 10) : "",
                  end_date: r.end_date ? r.end_date.slice(0, 10) : "",
                  class_count: r.class_count || 10,
                  duration: r.duration || 60,
                  overall_price: String(r.overall_price),
                  offer_price: r.offer_price ? String(r.offer_price) : "",
                  fee_plan: "single",
                  allowed_payment_methods: r.allowed_payment_methods?.length
                    ? r.allowed_payment_methods
                    : ["cash"],
                  pattern_times: Array.isArray(r.pattern_times) && r.pattern_times.length
                    ? r.pattern_times
                    : [
                        {
                          pattern: "weekly",
                          day: "Tuesday",
                          start_time: "17:00",
                          end_time: "18:00",
                          duration: 60,
                        },
                      ],
                });
              }}
              title="Sell Custom 1-on-1 to Student"
              className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-500/10"
            >
              <UserPlus className="h-4 w-4" />
            </button>
          )}
          <Link
            href={`/${tenant}/admin/batches/${r.id}`}
            title="View batch"
            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/10"
          >
            <Eye className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => openEdit(r)}
            title="Edit batch"
            className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-500/10"
          >
            <Edit className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(r)}
            title="Delete batch"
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
        title="Batch Management"
        description="Configure 5-section Group and Single (1-on-1) batches with schedules, coaches, venues, fee plans, and payment gateways."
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
          <div className="flex flex-wrap gap-2">
            <select
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">All Courses</option>
              {(coursesRes?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_name}
                </option>
              ))}
            </select>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
            >
              <option value="">Group &amp; Single</option>
              <option value="GROUP">Group</option>
              <option value="SINGLE">Single (1-on-1)</option>
            </select>
          </div>
        }
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Create Batch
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

      {/* 5-Section Create / Edit Modal */}
      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        mode={modalMode}
        title={modalMode === "create" ? "Create Batch (5 Sections)" : "Edit Batch"}
        size="2xl"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        isSubmitting={saveMutation.isPending}
      >
        <div className="space-y-5">
          {/* Section Switcher Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-border pb-3">
            {[
              { id: 1, label: "1. General" },
              { id: 2, label: "2. Class Schedule" },
              { id: 3, label: "3. Connect Coaches" },
              { id: 4, label: "4. Facility / Venue" },
              { id: 5, label: "5. Fee Setup & Gateways" },
            ].map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  activeSection === sec.id
                    ? "bg-indigo-600 text-white"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {sec.label}
              </button>
            ))}
          </div>

          {/* Section 1: General */}
          {activeSection === 1 && (
            <div className="space-y-4">
              <ImageUploadField
                label="Batch Image"
                value={form.batch_image}
                folder="batches"
                onChange={(url) => setForm((f) => ({ ...f, batch_image: url }))}
              />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Batch Name *</label>
                  <input
                    required
                    value={form.batch_name}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, batch_name: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Course *</label>
                  <select
                    required
                    value={form.course_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, course_id: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  >
                    <option value="">Select Course</option>
                    {(coursesRes?.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.course_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Batch Type *</label>
                  <select
                    value={form.batch_type}
                    onChange={(e) => {
                      const val = e.target.value as "GROUP" | "SINGLE";
                      setForm((f) => ({
                        ...f,
                        batch_type: val,
                        strength: val === "SINGLE" ? 1 : f.strength || 15,
                      }));
                    }}
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  >
                    <option value="GROUP">Group Batch</option>
                    <option value="SINGLE">Single (1-on-1, Strength 1)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Skill Level</label>
                  <select
                    value={form.skill_level}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, skill_level: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  >
                    {["BEGINNER", "INTERMEDIATE", "ADVANCED", "PRO"].map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Age Group</label>
                  <input
                    value={form.age_group}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, age_group: e.target.value }))
                    }
                    placeholder="e.g. U-14, Adults"
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Visibility</label>
                  <select
                    value={form.visibility}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        visibility: e.target.value as "PUBLIC" | "PRIVATE",
                      }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  >
                    <option value="PUBLIC">PUBLIC</option>
                    <option value="PRIVATE">PRIVATE</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">
                    Strength (Seats) {form.batch_type === "SINGLE" ? "(Locked to 1)" : ""}
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={form.batch_type === "SINGLE"}
                    value={form.batch_type === "SINGLE" ? 1 : form.strength}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, strength: Number(e.target.value) }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm disabled:opacity-60"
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
              <div className="space-y-1">
                <label className="text-xs font-medium">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  className="w-full rounded-xl border border-border bg-background p-3 text-sm"
                />
              </div>
            </div>
          )}

          {/* Section 2: Class Schedule */}
          {activeSection === 2 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Start Date</label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, start_date: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">End Date</label>
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, end_date: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Class Count</label>
                  <input
                    type="number"
                    min={0}
                    value={form.class_count}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, class_count: Number(e.target.value) }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Default Duration (mins)</label>
                  <input
                    type="number"
                    min={5}
                    value={form.duration}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, duration: Number(e.target.value) }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium">
                  Class Patterns (Multiple selectable)
                </label>
                <div className="flex flex-wrap gap-2">
                  {["daily", "weekly", "monthly", "custom"].map((pat) => {
                    const active = form.class_pattern.includes(pat);
                    return (
                      <button
                        key={pat}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            class_pattern: toggleArrayVal(f.class_pattern, pat),
                          }))
                        }
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold capitalize ${
                          active
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-border bg-background text-foreground"
                        }`}
                      >
                        {pat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium">Pattern Times</label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        pattern_times: [
                          ...f.pattern_times,
                          {
                            pattern: f.class_pattern[0] ?? "weekly",
                            day: "Wednesday",
                            start_time: "07:00",
                            end_time: "08:00",
                            duration: f.duration || 60,
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-600"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Time Slot
                  </button>
                </div>

                <div className="space-y-2">
                  {form.pattern_times.map((pt, idx) => (
                    <div
                      key={idx}
                      className="grid items-center gap-2 rounded-xl border border-border bg-background p-2.5 sm:grid-cols-6"
                    >
                      <select
                        value={pt.pattern}
                        onChange={(e) => {
                          const next = [...form.pattern_times];
                          next[idx] = { ...pt, pattern: e.target.value };
                          setForm((f) => ({ ...f, pattern_times: next }));
                        }}
                        className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                      >
                        {["daily", "weekly", "monthly", "custom"].map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                      <input
                        value={pt.day}
                        placeholder="Day (e.g. Monday or 15)"
                        onChange={(e) => {
                          const next = [...form.pattern_times];
                          next[idx] = { ...pt, day: e.target.value };
                          setForm((f) => ({ ...f, pattern_times: next }));
                        }}
                        className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                      />
                      <input
                        type="time"
                        value={pt.start_time}
                        onChange={(e) => {
                          const next = [...form.pattern_times];
                          next[idx] = { ...pt, start_time: e.target.value };
                          setForm((f) => ({ ...f, pattern_times: next }));
                        }}
                        className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                      />
                      <input
                        type="time"
                        value={pt.end_time}
                        onChange={(e) => {
                          const next = [...form.pattern_times];
                          next[idx] = { ...pt, end_time: e.target.value };
                          setForm((f) => ({ ...f, pattern_times: next }));
                        }}
                        className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                      />
                      <input
                        type="number"
                        value={pt.duration}
                        onChange={(e) => {
                          const next = [...form.pattern_times];
                          next[idx] = { ...pt, duration: Number(e.target.value) };
                          setForm((f) => ({ ...f, pattern_times: next }));
                        }}
                        className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            pattern_times: f.pattern_times.filter((_, i) => i !== idx),
                          }))
                        }
                        className="inline-flex h-8 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-500/10"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {modalMode === "create" && (
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={form.auto_generate_schedules}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        auto_generate_schedules: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-border"
                  />
                  Automatically generate timetable class schedule days on create
                </label>
              )}
            </div>
          )}

          {/* Section 3: Connect Coaches */}
          {activeSection === 3 && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Select one or more coaches assigned to teach this batch:
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {(coachesRes?.data ?? []).map((coach) => {
                  const checked = form.coach_ids.includes(coach.id);
                  return (
                    <label
                      key={coach.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition ${
                        checked
                          ? "border-indigo-600 bg-indigo-500/10"
                          : "border-border bg-background"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setForm((f) => ({
                            ...f,
                            coach_ids: toggleArrayVal(f.coach_ids, coach.id),
                          }))
                        }
                      />
                      <span className="font-medium">{coach.coach_name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section 4: Facility / Venue */}
          {activeSection === 4 && (
            <div className="space-y-3">
              <label className="block text-xs font-medium">
                Select Training Facility / Venue
              </label>
              <select
                value={form.venue_id}
                onChange={(e) => setForm((f) => ({ ...f, venue_id: e.target.value }))}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value="">No specific venue (Online / TBD)</option>
                {(venuesRes?.data ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.venue_name} ({v.venue_type})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Section 5: Fee Setup & Payment Gateways */}
          {activeSection === 5 && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Overall Price ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.overall_price}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, overall_price: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Offer Price ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.offer_price}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, offer_price: e.target.value }))
                    }
                    placeholder="Optional discounted price"
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </div>
              </div>

              {/* Payment Plans */}
              <div className="space-y-3 rounded-xl border border-border bg-background p-4">
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  Fee Plans (Single / Installment / Subscription)
                </p>
                <div className="grid gap-3 md:grid-cols-3">
                  {/* Single Plan */}
                  <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={!!form.fee_plans.single.enabled}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              single: { ...f.fee_plans.single, enabled: e.target.checked },
                            },
                          }))
                        }
                      />
                      Single Payment Plan
                    </label>
                    <input
                      type="number"
                      placeholder="Price"
                      value={form.fee_plans.single.price}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          fee_plans: {
                            ...f.fee_plans,
                            single: {
                              ...f.fee_plans.single,
                              price: Number(e.target.value),
                            },
                          },
                        }))
                      }
                      className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={form.fee_plans.single.discount_type}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              single: {
                                ...f.fee_plans.single,
                                discount_type: e.target.value as "PERCENTAGE" | "FIXED",
                              },
                            },
                          }))
                        }
                        className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
                      >
                        <option value="FIXED">Fixed Off</option>
                        <option value="PERCENTAGE">% Off</option>
                      </select>
                      <input
                        type="number"
                        placeholder="Offer"
                        value={form.fee_plans.single.discount_value}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              single: {
                                ...f.fee_plans.single,
                                discount_value: Number(e.target.value),
                              },
                            },
                          }))
                        }
                        className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
                      />
                    </div>
                  </div>

                  {/* Installment Plan */}
                  <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={!!form.fee_plans.installment.enabled}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              installment: {
                                ...f.fee_plans.installment,
                                enabled: e.target.checked,
                              },
                            },
                          }))
                        }
                      />
                      Installment Plan
                    </label>
                    <input
                      type="number"
                      placeholder="Per installment"
                      value={form.fee_plans.installment.price}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          fee_plans: {
                            ...f.fee_plans,
                            installment: {
                              ...f.fee_plans.installment,
                              price: Number(e.target.value),
                            },
                          },
                        }))
                      }
                      className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Installment count"
                      value={form.fee_plans.installment.count}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          fee_plans: {
                            ...f.fee_plans,
                            installment: {
                              ...f.fee_plans.installment,
                              count: Number(e.target.value),
                            },
                          },
                        }))
                      }
                      className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
                    />
                  </div>

                  {/* Subscription Plan */}
                  <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={!!form.fee_plans.subscription.enabled}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              subscription: {
                                ...f.fee_plans.subscription,
                                enabled: e.target.checked,
                              },
                            },
                          }))
                        }
                      />
                      Subscription Plan
                    </label>
                    <input
                      type="number"
                      placeholder="Recurring price"
                      value={form.fee_plans.subscription.price}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          fee_plans: {
                            ...f.fee_plans,
                            subscription: {
                              ...f.fee_plans.subscription,
                              price: Number(e.target.value),
                            },
                          },
                        }))
                      }
                      className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
                    />
                    <select
                      value={form.fee_plans.subscription.interval}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          fee_plans: {
                            ...f.fee_plans,
                            subscription: {
                              ...f.fee_plans.subscription,
                              interval: e.target.value,
                            },
                          },
                        }))
                      }
                      className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
                    >
                      <option value="WEEKLY">WEEKLY</option>
                      <option value="MONTHLY">MONTHLY</option>
                      <option value="QUARTERLY">QUARTERLY</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Allowed Payment Methods & Gateways */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="mb-2 text-xs font-bold uppercase text-muted-foreground">
                    Allowed Payment Methods
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: "cash", label: "Cash (Default)" },
                      { id: "upi", label: "UPI" },
                      { id: "card", label: "Card" },
                      { id: "emailmoney", label: "Email Money" },
                    ].map((m) => (
                      <label
                        key={m.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium"
                      >
                        <input
                          type="checkbox"
                          checked={form.allowed_payment_methods.includes(m.id)}
                          onChange={() =>
                            setForm((f) => ({
                              ...f,
                              allowed_payment_methods: toggleArrayVal(
                                f.allowed_payment_methods,
                                m.id
                              ),
                            }))
                          }
                        />
                        {m.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="mb-2 text-xs font-bold uppercase text-muted-foreground">
                    Payment Gateways
                  </p>
                  <div className="space-y-2 text-xs">
                    {[
                      { key: "concerto_vegaah", label: "Concerto Vegaah (UPI)" },
                      { key: "stripeconnect", label: "Stripe Connect (Global Card)" },
                      { key: "zumrails", label: "ZumRails (Email Money Canada)" },
                    ].map((g) => {
                      const gwKey = g.key as
                        | "concerto_vegaah"
                        | "stripeconnect"
                        | "zumrails";
                      return (
                        <label key={g.key} className="flex items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={!!form.payment_gateways[gwKey]?.enabled}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                payment_gateways: {
                                  ...f.payment_gateways,
                                  [gwKey]: {
                                    ...f.payment_gateways[gwKey],
                                    enabled: e.target.checked,
                                  },
                                },
                              }))
                            }
                          />
                          {g.label}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </FormModal>

      {/* Sell Custom 1-on-1 Single Batch Modal */}
      <FormModal
        open={!!sellTarget}
        onClose={() => setSellTarget(null)}
        mode="create"
        title={`Sell Custom 1-on-1 Package: ${sellTarget?.batch_name ?? ""}`}
        subtitle="Creates a customized private single-student batch with custom coach, timing, venue, and fee."
        size="xl"
        onSubmit={(e) => {
          e.preventDefault();
          sellMutation.mutate();
        }}
        isSubmitting={sellMutation.isPending}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-medium">Student *</label>
            <select
              required
              value={sellForm.student_id}
              onChange={(e) =>
                setSellForm((f) => ({ ...f, student_id: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Select Student</option>
              {(studentsRes?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.std_name} ({s.email})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Custom Batch Name *</label>
            <input
              required
              value={sellForm.batch_name}
              onChange={(e) =>
                setSellForm((f) => ({ ...f, batch_name: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Custom Venue</label>
            <select
              value={sellForm.venue_id}
              onChange={(e) =>
                setSellForm((f) => ({ ...f, venue_id: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Default / No venue</option>
              {(venuesRes?.data ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.venue_name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Custom Amount ({currency})</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                placeholder="Overall"
                value={sellForm.overall_price}
                onChange={(e) =>
                  setSellForm((f) => ({ ...f, overall_price: e.target.value }))
                }
                className="h-9 rounded-xl border border-border bg-background px-3 text-sm"
              />
              <input
                type="number"
                placeholder="Offer Price"
                value={sellForm.offer_price}
                onChange={(e) =>
                  setSellForm((f) => ({ ...f, offer_price: e.target.value }))
                }
                className="h-9 rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Start Date</label>
            <input
              type="date"
              value={sellForm.start_date}
              onChange={(e) =>
                setSellForm((f) => ({ ...f, start_date: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">End Date</label>
            <input
              type="date"
              value={sellForm.end_date}
              onChange={(e) =>
                setSellForm((f) => ({ ...f, end_date: e.target.value }))
              }
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium">Custom Coaches</label>
            <div className="flex flex-wrap gap-2">
              {(coachesRes?.data ?? []).map((c) => (
                <label
                  key={c.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={sellForm.coach_ids.includes(c.id)}
                    onChange={() =>
                      setSellForm((f) => ({
                        ...f,
                        coach_ids: toggleArrayVal(f.coach_ids, c.id),
                      }))
                    }
                  />
                  {c.coach_name}
                </label>
              ))}
            </div>
          </div>
        </div>
      </FormModal>

      <DeleteConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        itemName={deleteTarget?.batch_name}
        isDeleting={deleteMutation.isPending}
      />
    </div>
  );
}
