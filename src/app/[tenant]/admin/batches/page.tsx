"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Eye, MapPin, Plus, Trash2, UserPlus, X } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/timezone";
import {
  DAYS_OF_WEEK,
  GATEWAY_META,
  WEEKS_OF_MONTH,
  computeMinutesBetween,
  deriveAgeFormState,
  getCountryPaymentProfile,
  normalizeCountryPaymentConfig,
  type AgeGroupType,
  type GatewayKey,
  type NormalizedPaymentGatewaysPayload,
  type PaymentMethodKey,
} from "@/lib/batch-helpers";
import {
  calculateEndDateForClassCount,
  countScheduleOccurrencesInRange,
} from "@/lib/schedule-generator";

function sanitizeAgeValue(raw: string, fallback: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits === "") return "";
  const num = Number(digits);
  if (!Number.isFinite(num) || num > 100) return fallback;
  return String(num);
}

function blockInvalidAgeKeys(e: React.KeyboardEvent<HTMLInputElement>) {
  if (["-", "+", ".", "e", "E"].includes(e.key)) {
    e.preventDefault();
  }
}

interface PatternTimeRow {
  pattern: string;
  day?: string;
  week?: string;
  date?: string;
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
  age_group_type?: string | null;
  age_start?: number | null;
  age_end?: number | null;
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
    method_gateways?: Partial<Record<Exclude<PaymentMethodKey, "cash">, GatewayKey>>;
    concerto_vegaah?: { enabled?: boolean; label?: string };
    stripeconnect?: { enabled?: boolean; label?: string };
    zumrails?: { enabled?: boolean; label?: string };
  } | null;
  status: number;
  course: { id: string; course_name: string; category: string };
  venue: {
    id: string;
    venue_name: string;
    venue_type: string;
    image?: string | null;
    city?: string | null;
  } | null;
  batch_venues?: Array<{
    venue_id: string;
    venue: {
      id: string;
      venue_name: string;
      venue_type: string;
      image?: string | null;
      city?: string | null;
    };
  }>;
  batch_coaches: Array<{
    coach_id: string;
    coach: {
      id: string;
      coach_name: string;
      email?: string | null;
      coach_photo?: string | null;
    };
  }>;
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

const DEFAULT_GATEWAYS: NormalizedPaymentGatewaysPayload = {
  method_gateways: {},
  concerto_vegaah: { enabled: false, label: "Concerto Vegaah" },
  stripeconnect: { enabled: false, label: "Stripe Connect" },
  zumrails: { enabled: false, label: "ZumRails" },
};

const EMPTY_BATCH = {
  batch_name: "",
  course_id: "",
  batch_type: "GROUP" as "GROUP" | "SINGLE",
  skill_level: "BEGINNER",
  age_group_type: "RANGE" as AgeGroupType,
  single_age: "10",
  age_start: "5",
  age_end: "18",
  visibility: "PUBLIC" as "PUBLIC" | "PRIVATE",
  strength: 15,
  description: "",
  batch_image: "",
  start_date: "",
  end_date: "",
  class_count: 12 as number | string,
  duration: 60,
  class_pattern: ["weekly"] as string[],
  pattern_times: [
    {
      pattern: "weekly",
      day: "Monday",
      week: "1",
      date: "",
      start_time: "07:00",
      end_time: "08:00",
      duration: 60,
    },
  ] as PatternTimeRow[],
  auto_generate_schedules: true,
  coach_ids: [] as string[],
  venue_id: "",
  venue_ids: [] as string[],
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
  const tenantCountry = session?.tenant?.country ?? null;
  const paymentProfile = getCountryPaymentProfile(tenantCountry, currency);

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
  const [imageFile, setImageFile] = useState<File | null>(null);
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
      apiRequest<
        Array<{
          id: string;
          coach_name: string;
          email: string;
          coach_photo: string | null;
        }>
      >(`/api/tenant/${tenant}/admin/coaches?limit=100`),
  });

  const { data: venuesRes } = useQuery({
    queryKey: ["admin", tenant, "venues-opt"],
    queryFn: () =>
      apiRequest<
        Array<{
          id: string;
          venue_name: string;
          venue_type: string;
          image: string | null;
          city: string | null;
          capacity: number | null;
        }>
      >(`/api/tenant/${tenant}/admin/venues?limit=100`),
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
      if (
        form.age_group_type === "RANGE" &&
        Number(form.age_end || 0) < Number(form.age_start || 0)
      ) {
        throw new Error("Ending age must be greater than or equal to Starting age");
      }

      const normalizedSlots = form.pattern_times.map((pt) => ({
        ...pt,
        day: pt.pattern === "daily" ? "" : pt.day ?? "",
        duration: computeMinutesBetween(pt.start_time, pt.end_time),
      }));
      const derivedPatterns = Array.from(
        new Set(normalizedSlots.map((pt) => pt.pattern).filter(Boolean))
      );
      const normalizedPayment = normalizeCountryPaymentConfig(
        tenantCountry,
        currency,
        form.allowed_payment_methods,
        form.payment_gateways
      );
      const derivedDuration =
        normalizedSlots.find((s) => Number(s.duration) >= 5)?.duration ??
        (Number(form.duration) >= 5 ? Number(form.duration) : 60);
      const payload = {
        ...form,
        class_count: Math.max(0, Number(form.class_count || 0)),
        duration: derivedDuration,
        venue_id: form.venue_ids[0] ?? "",
        venue_ids: form.venue_ids,
        class_pattern: derivedPatterns,
        pattern_times: normalizedSlots,
        allowed_payment_methods: normalizedPayment.allowed_payment_methods,
        payment_gateways: normalizedPayment.payment_gateways,
        strength: form.batch_type === "SINGLE" ? 1 : Number(form.strength),
        overall_price: Number(form.overall_price || 0),
        offer_price: form.offer_price ? Number(form.offer_price) : null,
      };
      return apiSubmitWithFile({
        url:
          modalMode === "create"
            ? `/api/tenant/${tenant}/admin/batches`
            : `/api/tenant/${tenant}/admin/batches/${editingId}`,
        method: modalMode === "create" ? "POST" : "PUT",
        payload,
        file: imageFile,
        folder: "batches",
      });
    },
    onSuccess: async (res) => {
      toast({
        title: modalMode === "create" ? "Batch created" : "Batch updated",
        description: res.message,
        variant: "success",
      });
      setImageFile(null);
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
    setImageFile(null);
    const firstVenueId = venuesRes?.data?.[0]?.id;
    const initialPayment = normalizeCountryPaymentConfig(
      tenantCountry,
      currency,
      ["cash"],
      {}
    );
    setForm({
      ...EMPTY_BATCH,
      course_id: coursesRes?.data?.[0]?.id ?? "",
      venue_id: firstVenueId ?? "",
      venue_ids: firstVenueId ? [firstVenueId] : [],
      allowed_payment_methods: initialPayment.allowed_payment_methods,
      payment_gateways: initialPayment.payment_gateways,
    });
    setModalOpen(true);
  }

  function openEdit(b: BatchRecord) {
    setModalMode("edit");
    setEditingId(b.id);
    setActiveSection(1);
    setImageFile(null);
    const derivedAge = deriveAgeFormState(b);
    const normalizedTimes: PatternTimeRow[] = Array.isArray(b.pattern_times)
      ? b.pattern_times.map((pt) => ({
          pattern: (pt.pattern || "weekly").toLowerCase(),
          day: pt.day ?? (pt.pattern === "weekly" || pt.pattern === "monthly" ? "Monday" : ""),
          week: pt.week ?? "1",
          date: pt.date ?? "",
          start_time: pt.start_time || "07:00",
          end_time: pt.end_time || "08:00",
          duration: computeMinutesBetween(pt.start_time || "07:00", pt.end_time || "08:00"),
        }))
      : [];
    const existingVenueIds = b.batch_venues?.length
      ? b.batch_venues.map((bv) => bv.venue_id)
      : b.venue_id
        ? [b.venue_id]
        : [];
    const normalizedPay = normalizeCountryPaymentConfig(
      tenantCountry,
      currency,
      b.allowed_payment_methods,
      b.payment_gateways
    );

    setForm({
      batch_name: b.batch_name,
      course_id: b.course_id,
      batch_type: b.batch_type,
      skill_level: b.skill_level ?? "BEGINNER",
      age_group_type: derivedAge.age_group_type,
      single_age: derivedAge.single_age,
      age_start: derivedAge.age_start,
      age_end: derivedAge.age_end,
      visibility: b.visibility,
      strength: b.strength,
      description: b.description ?? "",
      batch_image: b.batch_image ?? "",
      start_date: b.start_date ? b.start_date.slice(0, 10) : "",
      end_date: b.end_date ? b.end_date.slice(0, 10) : "",
      class_count: b.class_count,
      duration: b.duration,
      class_pattern: b.class_pattern?.length ? b.class_pattern : ["weekly"],
      pattern_times: normalizedTimes,
      auto_generate_schedules: false,
      coach_ids: b.batch_coaches.map((bc) => bc.coach_id),
      venue_id: existingVenueIds[0] ?? "",
      venue_ids: existingVenueIds,
      overall_price: String(b.overall_price ?? 0),
      offer_price: b.offer_price ? String(b.offer_price) : "",
      fee_plans: {
        single: { ...DEFAULT_FEE_PLANS.single, ...b.fee_plans?.single },
        installment: { ...DEFAULT_FEE_PLANS.installment, ...b.fee_plans?.installment },
        subscription: { ...DEFAULT_FEE_PLANS.subscription, ...b.fee_plans?.subscription },
      },
      allowed_payment_methods: normalizedPay.allowed_payment_methods,
      payment_gateways: normalizedPay.payment_gateways,
      status: b.status,
    });
    setModalOpen(true);
  }

  function toggleArrayVal(list: string[], val: string): string[] {
    return list.includes(val) ? list.filter((i) => i !== val) : [...list, val];
  }

  function syncScheduleWithDates(
    nextStart: string,
    nextEnd: string,
    nextPatterns: PatternTimeRow[],
    currentCount: number | string
  ): { end_date: string; class_count: number | string } {
    if (!nextPatterns.length) {
      return { end_date: nextEnd, class_count: currentCount };
    }
    if (nextStart && nextEnd && nextStart <= nextEnd) {
      return {
        end_date: nextEnd,
        class_count: countScheduleOccurrencesInRange({
          startDate: nextStart,
          endDate: nextEnd,
          patternTimes: nextPatterns,
        }),
      };
    }
    if (nextStart && (!nextEnd || nextStart > nextEnd) && Number(currentCount) >= 1) {
      const derivedEnd = calculateEndDateForClassCount({
        startDate: nextStart,
        targetCount: Number(currentCount),
        patternTimes: nextPatterns,
      });
      if (derivedEnd) {
        return { end_date: derivedEnd, class_count: currentCount };
      }
    }
    return { end_date: nextEnd, class_count: currentCount };
  }

  function updatePatternSlot(idx: number, patch: Partial<PatternTimeRow>) {
    setForm((f) => {
      const next = [...f.pattern_times];
      const current = next[idx];
      if (!current) return f;

      const updated: PatternTimeRow = { ...current, ...patch };

      if (patch.pattern && patch.pattern !== current.pattern) {
        if (patch.pattern === "daily") {
          updated.day = "";
          updated.week = "";
          updated.date = "";
        } else if (patch.pattern === "weekly") {
          updated.day = current.day || "Monday";
          updated.week = "";
          updated.date = "";
        } else if (patch.pattern === "monthly") {
          updated.week = current.week || "1";
          updated.day = current.day || "Monday";
          updated.date = "";
        } else if (patch.pattern === "custom") {
          updated.date = current.date || f.start_date || "";
          updated.day = "";
          updated.week = "";
        }
      }

      updated.duration = computeMinutesBetween(
        updated.start_time,
        updated.end_time
      );
      next[idx] = updated;

      const affectsOccurrences =
        patch.pattern !== undefined ||
        patch.day !== undefined ||
        patch.week !== undefined ||
        patch.date !== undefined;

      if (affectsOccurrences) {
        const synced = syncScheduleWithDates(
          f.start_date,
          f.end_date,
          next,
          f.class_count
        );
        return {
          ...f,
          pattern_times: next,
          end_date: synced.end_date,
          class_count: synced.class_count,
        };
      }

      return { ...f, pattern_times: next };
    });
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
        <div className="space-y-1 text-xs">
          {r.batch_coaches.length > 0 ? (
            <div className="space-y-1">
              {r.batch_coaches.map((c) => (
                <div key={c.coach_id} className="flex items-center gap-2">
                  {c.coach.coach_photo ? (
                    <CloudImage
                      src={c.coach.coach_photo}
                      alt={c.coach.coach_name}
                      width={48}
                      height={48}
                      className="h-5 w-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500/15 text-[9px] font-bold text-indigo-600">
                      {c.coach.coach_name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="truncate font-medium">
                    {c.coach.coach_name}
                    {c.coach.email ? ` (${c.coach.email})` : ""}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="font-medium">Unassigned</p>
          )}
          <p className="text-muted-foreground">
            {r.batch_venues?.length
              ? r.batch_venues.map((bv) => bv.venue.venue_name).join(", ")
              : r.venue?.venue_name ?? "No venue"}
          </p>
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
            <Button
              type="button"
              variant="ghost"
              size="icon"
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
              className="h-8 w-8 text-amber-600 hover:bg-amber-500/10"
            >
              <UserPlus className="h-4 w-4" />
            </Button>
          )}
          <Link
            href={`/${tenant}/admin/batches/${r.id}`}
            title="View batch"
            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/10"
          >
            <Eye className="h-4 w-4" />
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => openEdit(r)}
            title="Edit batch"
            className="h-8 w-8 text-indigo-600 hover:bg-indigo-500/10"
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(r)}
            title="Delete batch"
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
              className="w-44"
            />
            <AppSelect
              value={typeFilter}
              onValueChange={(val) => {
                setTypeFilter(val);
                setPage(1);
              }}
              options={[
                { value: "", label: "Group & Single" },
                { value: "GROUP", label: "Group" },
                { value: "SINGLE", label: "Single (1-on-1)" },
              ]}
              className="w-40"
            />
          </div>
        }
        actions={
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Create Batch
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
              <Button
                key={sec.id}
                type="button"
                size="sm"
                variant={activeSection === sec.id ? "default" : "secondary"}
                onClick={() => setActiveSection(sec.id)}
              >
                {sec.label}
              </Button>
            ))}
          </div>

          {/* Section 1: General */}
          {activeSection === 1 && (
            <div className="space-y-4">
              <ImageUploadField
                label="Batch Image"
                value={form.batch_image}
                file={imageFile}
                onChange={(url) => setForm((f) => ({ ...f, batch_image: url }))}
                onFileChange={setImageFile}
              />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Batch Name *</Label>
                  <Input
                    required
                    value={form.batch_name}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, batch_name: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Course *</Label>
                  <AppSelect
                    value={form.course_id}
                    onValueChange={(val) =>
                      setForm((f) => ({ ...f, course_id: val }))
                    }
                    placeholder="Select Course"
                    options={[
                      { value: "", label: "Select Course" },
                      ...(coursesRes?.data ?? []).map((c) => ({
                        value: c.id,
                        label: c.course_name,
                      })),
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Batch Type *</Label>
                  <AppSelect
                    value={form.batch_type}
                    onValueChange={(val) => {
                      const next = val as "GROUP" | "SINGLE";
                      setForm((f) => ({
                        ...f,
                        batch_type: next,
                        strength: next === "SINGLE" ? 1 : f.strength || 15,
                      }));
                    }}
                    options={[
                      { value: "GROUP", label: "Group Batch" },
                      { value: "SINGLE", label: "Single (1-on-1, Strength 1)" },
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Skill Level</Label>
                  <AppSelect
                    value={form.skill_level}
                    onValueChange={(val) =>
                      setForm((f) => ({ ...f, skill_level: val }))
                    }
                    options={["BEGINNER", "INTERMEDIATE", "ADVANCED", "PRO"].map(
                      (l) => ({ value: l, label: l })
                    )}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Age Group Type *</Label>
                  <AppSelect
                    value={form.age_group_type}
                    onValueChange={(val) => {
                      const nextType = val as AgeGroupType;
                      setForm((f) => ({
                        ...f,
                        age_group_type: nextType,
                        ...(nextType === "SINGLE"
                          ? { single_age: f.single_age || "10" }
                          : nextType === "BELOW"
                            ? { single_age: f.single_age || "18" }
                            : nextType === "ABOVE"
                              ? { single_age: f.single_age || "18" }
                              : {
                                  age_start: f.age_start || "5",
                                  age_end: f.age_end || "18",
                                }),
                      }));
                    }}
                    options={[
                      { value: "SINGLE", label: "Single" },
                      { value: "RANGE", label: "Range" },
                      { value: "BELOW", label: "Below" },
                      { value: "ABOVE", label: "Above" },
                    ]}
                  />
                </div>
                {form.age_group_type === "RANGE" ? (
                  <>
                    <div className="space-y-1.5">
                      <Label>Starting Age (0 - 100) *</Label>
                      <Input
                        type="number"
                        required
                        min={0}
                        max={100}
                        step={1}
                        inputMode="numeric"
                        value={form.age_start}
                        onKeyDown={blockInvalidAgeKeys}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            age_start: sanitizeAgeValue(
                              e.target.value,
                              f.age_start
                            ),
                          }))
                        }
                        placeholder="0 - 100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Ending Age (0 - 100) *</Label>
                      <Input
                        type="number"
                        required
                        min={0}
                        max={100}
                        step={1}
                        inputMode="numeric"
                        value={form.age_end}
                        onKeyDown={blockInvalidAgeKeys}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            age_end: sanitizeAgeValue(e.target.value, f.age_end),
                          }))
                        }
                        placeholder="0 - 100"
                      />
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <Label>
                      {form.age_group_type === "SINGLE"
                        ? "Age (0 - 100) *"
                        : form.age_group_type === "BELOW"
                          ? "Below Age (0 - 100) *"
                          : "Above Age (0 - 100) *"}
                    </Label>
                    <Input
                      type="number"
                      required
                      min={0}
                      max={100}
                      step={1}
                      inputMode="numeric"
                      value={form.single_age}
                      onKeyDown={blockInvalidAgeKeys}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          single_age: sanitizeAgeValue(
                            e.target.value,
                            f.single_age
                          ),
                        }))
                      }
                      placeholder="0 - 100"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label>Visibility</Label>
                  <AppSelect
                    value={form.visibility}
                    onValueChange={(val) =>
                      setForm((f) => ({
                        ...f,
                        visibility: val as "PUBLIC" | "PRIVATE",
                      }))
                    }
                    options={[
                      { value: "PUBLIC", label: "PUBLIC" },
                      { value: "PRIVATE", label: "PRIVATE" },
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>
                    Strength (Seats) {form.batch_type === "SINGLE" ? "(Locked to 1)" : ""}
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    disabled={form.batch_type === "SINGLE"}
                    value={form.batch_type === "SINGLE" ? 1 : form.strength}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, strength: Number(e.target.value) }))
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
          )}

          {/* Section 2: Class Schedule */}
          {activeSection === 2 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Start Date</Label>
                  <Input
                    type="date"
                    value={form.start_date}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setForm((f) => {
                        const synced = syncScheduleWithDates(
                          nextStart,
                          f.end_date,
                          f.pattern_times,
                          f.class_count
                        );
                        return {
                          ...f,
                          start_date: nextStart,
                          end_date: synced.end_date,
                          class_count: synced.class_count,
                        };
                      });
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>End Date</Label>
                  <Input
                    type="date"
                    value={form.end_date}
                    onChange={(e) => {
                      const nextEnd = e.target.value;
                      setForm((f) => {
                        const synced = syncScheduleWithDates(
                          f.start_date,
                          nextEnd,
                          f.pattern_times,
                          f.class_count
                        );
                        return {
                          ...f,
                          end_date: synced.end_date,
                          class_count: synced.class_count,
                        };
                      });
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Class Count</Label>
                  <Input
                    type="number"
                    min={0}
                    value={form.class_count}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setForm((f) => {
                        if (raw === "") {
                          return { ...f, class_count: "" };
                        }
                        const nextCount = Math.max(0, Math.floor(Number(raw)));
                        if (!Number.isFinite(nextCount)) return f;
                        if (
                          nextCount >= 1 &&
                          f.start_date &&
                          f.pattern_times.length > 0
                        ) {
                          const computedEnd = calculateEndDateForClassCount({
                            startDate: f.start_date,
                            targetCount: nextCount,
                            patternTimes: f.pattern_times,
                          });
                          if (computedEnd) {
                            return {
                              ...f,
                              class_count: nextCount,
                              end_date: computedEnd,
                            };
                          }
                        }
                        return { ...f, class_count: nextCount };
                      });
                    }}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Auto-updates with dates &amp; patterns; editing count adjusts End Date.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Pattern Times</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setForm((f) => {
                        const nextPatterns = [
                          ...f.pattern_times,
                          {
                            pattern: "weekly",
                            day: "Monday",
                            week: "1",
                            date: "",
                            start_time: "07:00",
                            end_time: "08:00",
                            duration: 60,
                          },
                        ];
                        const synced = syncScheduleWithDates(
                          f.start_date,
                          f.end_date,
                          nextPatterns,
                          f.class_count
                        );
                        return {
                          ...f,
                          pattern_times: nextPatterns,
                          end_date: synced.end_date,
                          class_count: synced.class_count,
                        };
                      })
                    }
                    className="h-7 bg-indigo-500/10 px-2.5 text-indigo-600 hover:bg-indigo-500/20"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Time Slot
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {form.pattern_times.map((pt, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-background p-3"
                    >
                      <div className="min-w-[115px] flex-1 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">
                          Pattern
                        </Label>
                        <AppSelect
                          value={pt.pattern}
                          onValueChange={(val) =>
                            updatePatternSlot(idx, { pattern: val })
                          }
                          options={[
                            { value: "daily", label: "Daily" },
                            { value: "weekly", label: "Weekly" },
                            { value: "monthly", label: "Monthly" },
                            { value: "custom", label: "Custom" },
                          ]}
                          className="h-8 text-xs"
                        />
                      </div>

                      {pt.pattern === "weekly" && (
                        <div className="min-w-[130px] flex-1 space-y-1">
                          <Label className="text-[11px] text-muted-foreground">
                            Day
                          </Label>
                          <AppSelect
                            value={pt.day || "Monday"}
                            onValueChange={(val) =>
                              updatePatternSlot(idx, { day: val })
                            }
                            options={DAYS_OF_WEEK.map((d) => ({
                              value: d,
                              label: d,
                            }))}
                            className="h-8 text-xs"
                          />
                        </div>
                      )}

                      {pt.pattern === "monthly" && (
                        <>
                          <div className="min-w-[110px] flex-1 space-y-1">
                            <Label className="text-[11px] text-muted-foreground">
                              Week
                            </Label>
                            <AppSelect
                              value={pt.week || "1"}
                              onValueChange={(val) =>
                                updatePatternSlot(idx, { week: val })
                              }
                              options={WEEKS_OF_MONTH.map((w) => ({
                                value: w.value,
                                label: w.label,
                              }))}
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="min-w-[130px] flex-1 space-y-1">
                            <Label className="text-[11px] text-muted-foreground">
                              Day
                            </Label>
                            <AppSelect
                              value={pt.day || "Monday"}
                              onValueChange={(val) =>
                                updatePatternSlot(idx, { day: val })
                              }
                              options={DAYS_OF_WEEK.map((d) => ({
                                value: d,
                                label: d,
                              }))}
                              className="h-8 text-xs"
                            />
                          </div>
                        </>
                      )}

                      {pt.pattern === "custom" && (
                        <div className="min-w-[140px] flex-1 space-y-1">
                          <Label className="text-[11px] text-muted-foreground">
                            Date
                          </Label>
                          <Input
                            type="date"
                            value={pt.date ?? ""}
                            onChange={(e) =>
                              updatePatternSlot(idx, { date: e.target.value })
                            }
                            className="h-8 rounded-lg bg-card px-2 text-xs"
                          />
                        </div>
                      )}

                      <div className="min-w-[115px] flex-1 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">
                          Start Time
                        </Label>
                        <Input
                          type="time"
                          value={pt.start_time}
                          onChange={(e) =>
                            updatePatternSlot(idx, { start_time: e.target.value })
                          }
                          className="h-8 rounded-lg bg-card px-2 text-xs"
                        />
                      </div>

                      <div className="min-w-[115px] flex-1 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">
                          End Time
                        </Label>
                        <Input
                          type="time"
                          value={pt.end_time}
                          onChange={(e) =>
                            updatePatternSlot(idx, { end_time: e.target.value })
                          }
                          className="h-8 rounded-lg bg-card px-2 text-xs"
                        />
                      </div>

                      <div className="w-24 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">
                          Duration (mins)
                        </Label>
                        <Input
                          type="number"
                          readOnly
                          value={pt.duration}
                          className="h-8 rounded-lg bg-muted px-2 text-xs text-muted-foreground"
                        />
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setForm((f) => {
                            const nextPatterns = f.pattern_times.filter(
                              (_, i) => i !== idx
                            );
                            const synced = syncScheduleWithDates(
                              f.start_date,
                              f.end_date,
                              nextPatterns,
                              f.class_count
                            );
                            return {
                              ...f,
                              pattern_times: nextPatterns,
                              end_date: synced.end_date,
                              class_count:
                                nextPatterns.length > 0 ? synced.class_count : 0,
                            };
                          })
                        }
                        className="h-8 w-8 shrink-0 text-rose-600 hover:bg-rose-500/10"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              {modalMode === "create" && (
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <Checkbox
                    checked={form.auto_generate_schedules}
                    onCheckedChange={(checked) =>
                      setForm((f) => ({
                        ...f,
                        auto_generate_schedules: Boolean(checked),
                      }))
                    }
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
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          setForm((f) => ({
                            ...f,
                            coach_ids: toggleArrayVal(f.coach_ids, coach.id),
                          }))
                        }
                      />
                      {coach.coach_photo ? (
                        <CloudImage
                          src={coach.coach_photo}
                          alt={coach.coach_name}
                          width={80}
                          height={80}
                          className="h-9 w-9 shrink-0 rounded-xl object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-xs font-bold text-emerald-600">
                          {coach.coach_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">
                          {coach.coach_name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {coach.email}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section 4: Facility / Venue */}
          {activeSection === 4 && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Select one or more training venues / facilities for this batch:
              </p>
              {(venuesRes?.data ?? []).length === 0 ? (
                <p className="rounded-xl border border-border bg-background p-4 text-xs text-muted-foreground">
                  No active venues configured yet. You can add venues under Venues management.
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {(venuesRes?.data ?? []).map((venue) => {
                    const checked = form.venue_ids.includes(venue.id);
                    return (
                      <label
                        key={venue.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition ${
                          checked
                            ? "border-indigo-600 bg-indigo-500/10"
                            : "border-border bg-background"
                        }`}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() =>
                            setForm((f) => {
                              const nextIds = toggleArrayVal(f.venue_ids, venue.id);
                              return {
                                ...f,
                                venue_ids: nextIds,
                                venue_id: nextIds[0] ?? "",
                              };
                            })
                          }
                        />
                        {venue.image ? (
                          <CloudImage
                            src={venue.image}
                            alt={venue.venue_name}
                            width={80}
                            height={80}
                            className="h-9 w-9 shrink-0 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600">
                            <MapPin className="h-4 w-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {venue.venue_name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {venue.venue_type}
                            {venue.city ? ` • ${venue.city}` : ""}
                            {venue.capacity ? ` • Cap ${venue.capacity}` : ""}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section 5: Fee Setup & Payment Gateways */}
          {activeSection === 5 && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Overall Price ({currency})</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.overall_price}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, overall_price: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Offer Price ({currency})</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.offer_price}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, offer_price: e.target.value }))
                    }
                    placeholder="Optional discounted price"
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
                  <div className="space-y-2.5 rounded-xl border border-border bg-card p-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                      <Checkbox
                        checked={!!form.fee_plans.single.enabled}
                        onCheckedChange={(checked) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              single: { ...f.fee_plans.single, enabled: Boolean(checked) },
                            },
                          }))
                        }
                      />
                      Single Payment Plan
                    </label>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">
                        Plan Price ({currency})
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        placeholder="0"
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
                        className="h-8 rounded-lg px-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium text-muted-foreground">
                          Discount Type
                        </Label>
                        <AppSelect
                          value={form.fee_plans.single.discount_type}
                          onValueChange={(val) =>
                            setForm((f) => ({
                              ...f,
                              fee_plans: {
                                ...f.fee_plans,
                                single: {
                                  ...f.fee_plans.single,
                                  discount_type: val as "PERCENTAGE" | "FIXED",
                                },
                              },
                            }))
                          }
                          options={[
                            { value: "FIXED", label: "Fixed Off" },
                            { value: "PERCENTAGE", label: "% Off" },
                          ]}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium text-muted-foreground">
                          Discount Value
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          placeholder="0"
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
                          className="h-8 rounded-lg px-2 text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Installment Plan */}
                  <div className="space-y-2.5 rounded-xl border border-border bg-card p-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                      <Checkbox
                        checked={!!form.fee_plans.installment.enabled}
                        onCheckedChange={(checked) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              installment: {
                                ...f.fee_plans.installment,
                                enabled: Boolean(checked),
                              },
                            },
                          }))
                        }
                      />
                      Installment Plan
                    </label>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">
                        Per Installment Price ({currency})
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        placeholder="0"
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
                        className="h-8 rounded-lg px-2 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">
                        Installment Count
                      </Label>
                      <Input
                        type="number"
                        min={1}
                        placeholder="3"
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
                        className="h-8 rounded-lg px-2 text-xs"
                      />
                    </div>
                  </div>

                  {/* Subscription Plan */}
                  <div className="space-y-2.5 rounded-xl border border-border bg-card p-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                      <Checkbox
                        checked={!!form.fee_plans.subscription.enabled}
                        onCheckedChange={(checked) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              subscription: {
                                ...f.fee_plans.subscription,
                                enabled: Boolean(checked),
                              },
                            },
                          }))
                        }
                      />
                      Subscription Plan
                    </label>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">
                        Recurring Price ({currency})
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        placeholder="0"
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
                        className="h-8 rounded-lg px-2 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">
                        Billing Interval
                      </Label>
                      <AppSelect
                        value={form.fee_plans.subscription.interval}
                        onValueChange={(val) =>
                          setForm((f) => ({
                            ...f,
                            fee_plans: {
                              ...f.fee_plans,
                              subscription: {
                                ...f.fee_plans.subscription,
                                interval: val,
                              },
                            },
                          }))
                        }
                        options={[
                          { value: "WEEKLY", label: "Weekly" },
                          { value: "MONTHLY", label: "Monthly" },
                          { value: "QUARTERLY", label: "Quarterly" },
                        ]}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Allowed Payment Methods & Gateways (Country-Aware, 1 Gateway per Method) */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-background p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase text-muted-foreground">
                      Allowed Payment Methods
                    </p>
                    <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                      {paymentProfile.regionLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {paymentProfile.methods.map((m) => (
                      <label
                        key={m.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium"
                      >
                        <Checkbox
                          checked={form.allowed_payment_methods.includes(m.id)}
                          onCheckedChange={() =>
                            setForm((f) => {
                              const toggled = toggleArrayVal(
                                f.allowed_payment_methods,
                                m.id
                              );
                              const nextCfg = normalizeCountryPaymentConfig(
                                tenantCountry,
                                currency,
                                toggled,
                                f.payment_gateways
                              );
                              return {
                                ...f,
                                allowed_payment_methods:
                                  nextCfg.allowed_payment_methods,
                                payment_gateways: nextCfg.payment_gateways,
                              };
                            })
                          }
                        />
                        {m.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="mb-2 text-xs font-bold uppercase text-muted-foreground">
                    Payment Gateways (1 Per Method)
                  </p>
                  {(() => {
                    const onlineMethods = paymentProfile.methods.filter(
                      (m) =>
                        m.id !== "cash" &&
                        form.allowed_payment_methods.includes(m.id)
                    );
                    if (onlineMethods.length === 0) {
                      return (
                        <p className="text-xs text-muted-foreground">
                          Select an online payment method on the left to choose its gateway.
                        </p>
                      );
                    }
                    return (
                      <div className="space-y-3 text-xs">
                        {onlineMethods.map((methodDef) => {
                          const selectedGw =
                            form.payment_gateways.method_gateways[
                              methodDef.id as Exclude<PaymentMethodKey, "cash">
                            ] ?? methodDef.gateways[0];

                          return (
                            <div
                              key={methodDef.id}
                              className="space-y-1.5 rounded-lg border border-border bg-card p-2.5"
                            >
                              <p className="font-semibold text-foreground">
                                {methodDef.label} Gateway
                                {methodDef.gateways.length > 1
                                  ? " (Select 1)"
                                  : ""}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {methodDef.gateways.map((gwKey) => {
                                  const active = selectedGw === gwKey;
                                  const meta = GATEWAY_META[gwKey];
                                  return (
                                    <button
                                      key={gwKey}
                                      type="button"
                                      onClick={() =>
                                        setForm((f) => {
                                          const nextRaw = {
                                            ...f.payment_gateways,
                                            method_gateways: {
                                              ...f.payment_gateways
                                                .method_gateways,
                                              [methodDef.id]: gwKey,
                                            },
                                          };
                                          const nextCfg =
                                            normalizeCountryPaymentConfig(
                                              tenantCountry,
                                              currency,
                                              f.allowed_payment_methods,
                                              nextRaw
                                            );
                                          return {
                                            ...f,
                                            allowed_payment_methods:
                                              nextCfg.allowed_payment_methods,
                                            payment_gateways:
                                              nextCfg.payment_gateways,
                                          };
                                        })
                                      }
                                      className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                                        active
                                          ? "border-indigo-600 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300"
                                          : "border-border bg-background text-foreground hover:bg-muted"
                                      }`}
                                    >
                                      <span
                                        className={`h-3 w-3 rounded-full border-2 ${
                                          active
                                            ? "border-indigo-600 bg-indigo-600"
                                            : "border-muted-foreground"
                                        }`}
                                      />
                                      {meta.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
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
          <div className="space-y-1.5">
            <Label>Student *</Label>
            <AppSelect
              value={sellForm.student_id}
              onValueChange={(val) =>
                setSellForm((f) => ({ ...f, student_id: val }))
              }
              options={[
                { value: "", label: "Select Student" },
                ...(studentsRes?.data ?? []).map((s) => ({
                  value: s.id,
                  label: `${s.std_name} (${s.email})`,
                })),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Custom Batch Name *</Label>
            <Input
              required
              value={sellForm.batch_name}
              onChange={(e) =>
                setSellForm((f) => ({ ...f, batch_name: e.target.value }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Custom Venue</Label>
            <AppSelect
              value={sellForm.venue_id}
              onValueChange={(val) =>
                setSellForm((f) => ({ ...f, venue_id: val }))
              }
              options={[
                { value: "", label: "Default / No venue" },
                ...(venuesRes?.data ?? []).map((v) => ({
                  value: v.id,
                  label: v.venue_name,
                })),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Custom Amount ({currency})</Label>
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="number"
                placeholder="Overall"
                value={sellForm.overall_price}
                onChange={(e) =>
                  setSellForm((f) => ({ ...f, overall_price: e.target.value }))
                }
              />
              <Input
                type="number"
                placeholder="Offer Price"
                value={sellForm.offer_price}
                onChange={(e) =>
                  setSellForm((f) => ({ ...f, offer_price: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Start Date</Label>
            <Input
              type="date"
              value={sellForm.start_date}
              onChange={(e) =>
                setSellForm((f) => ({ ...f, start_date: e.target.value }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>End Date</Label>
            <Input
              type="date"
              value={sellForm.end_date}
              onChange={(e) =>
                setSellForm((f) => ({ ...f, end_date: e.target.value }))
              }
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Custom Coaches</Label>
            <div className="flex flex-wrap gap-2">
              {(coachesRes?.data ?? []).map((c) => (
                <label
                  key={c.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2 text-xs"
                >
                  <Checkbox
                    checked={sellForm.coach_ids.includes(c.id)}
                    onCheckedChange={() =>
                      setSellForm((f) => ({
                        ...f,
                        coach_ids: toggleArrayVal(f.coach_ids, c.id),
                      }))
                    }
                  />
                  {c.coach_photo ? (
                    <CloudImage
                      src={c.coach_photo}
                      alt={c.coach_name}
                      width={64}
                      height={64}
                      className="h-7 w-7 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-[10px] font-bold text-emerald-600">
                      {c.coach_name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">{c.coach_name}</p>
                    <p className="text-[11px] text-muted-foreground">{c.email}</p>
                  </div>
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
