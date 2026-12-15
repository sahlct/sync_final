"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CloudImage } from "@/components/ui/CloudImage";
import { formatMoney, formatTenantDateOnly } from "@/lib/timezone";

interface BatchDetailData {
  id: string;
  batch_name: string;
  batch_type: string;
  skill_level: string | null;
  age_group: string | null;
  visibility: string;
  strength: number;
  description: string | null;
  overall_price: string;
  offer_price: string | null;
  allowed_payment_methods: string[];
  course: { course_name: string; category: string };
  venue: { venue_name: string; venue_type: string } | null;
  batch_venues?: Array<{
    venue_id: string;
    venue: { venue_name: string; venue_type: string; city?: string | null };
  }>;
  batch_coaches: Array<{
    coach: {
      id: string;
      coach_name: string;
      email: string;
      coach_photo: string | null;
    };
  }>;
  enrollments: Array<{
    id: string;
    net_amount: string;
    paid_amount: string;
    student: { id: string; std_name: string; email: string; contact_no: string };
  }>;
  class_schedules: Array<{
    id: string;
    title: string;
    schedule_date: string;
    start_time: string;
    end_time: string;
    session_status: string;
    coach: { coach_name: string } | null;
  }>;
}

export default function BatchDetailPage() {
  const { tenant, id } = useParams<{ tenant: string; id: string }>();
  const { session } = useAuth();
  const tz = session?.tenant?.timezone ?? "UTC";
  const currency = session?.tenant?.currency ?? "USD";

  const { data: batch, isLoading } = useQuery({
    queryKey: ["admin", tenant, "batch-detail", id],
    queryFn: async () => {
      const res = await apiRequest<BatchDetailData>(
        `/api/tenant/${tenant}/admin/batches/${id}`
      );
      return res.data;
    },
  });

  if (isLoading || !batch) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={batch.batch_name}
        description={`${batch.course.course_name} (${batch.course.category}) • ${batch.batch_type} • Strength: ${batch.strength}`}
        backHref={`/${tenant}/admin/batches`}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Type &amp; Visibility</p>
          <div className="mt-2 flex gap-2">
            <StatusBadge value={batch.batch_type} />
            <StatusBadge value={batch.visibility} />
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Facility / Venue</p>
          <p className="mt-1 text-sm font-bold">
            {batch.batch_venues?.length
              ? batch.batch_venues
                  .map((bv) => `${bv.venue.venue_name} (${bv.venue.venue_type})`)
                  .join(", ")
              : batch.venue
                ? `${batch.venue.venue_name} (${batch.venue.venue_type})`
                : "Not assigned"}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Fee Setup</p>
          <p className="mt-1 text-sm font-bold">
            {formatMoney(batch.offer_price ?? batch.overall_price, currency)}
          </p>
          <p className="text-xs text-muted-foreground">
            Methods: {batch.allowed_payment_methods.join(", ")}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Connected Coaches</p>
          <div className="mt-2 space-y-2">
            {batch.batch_coaches.length > 0 ? (
              batch.batch_coaches.map((c) => (
                <div key={c.coach.id} className="flex items-center gap-2.5 text-xs">
                  {c.coach.coach_photo ? (
                    <CloudImage
                      src={c.coach.coach_photo}
                      alt={c.coach.coach_name}
                      width={64}
                      height={64}
                      className="h-7 w-7 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-[10px] font-bold text-emerald-600">
                      {c.coach.coach_name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {c.coach.coach_name}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {c.coach.email}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm font-bold">None</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="mb-3 text-base font-bold">
            Enrolled Students ({batch.enrollments.length}/{batch.strength})
          </h2>
          <div className="space-y-2">
            {batch.enrollments.map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-foreground">{e.student.std_name}</p>
                  <p className="text-muted-foreground">{e.student.email}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">
                    Paid {formatMoney(e.paid_amount, currency)} /{" "}
                    {formatMoney(e.net_amount, currency)}
                  </p>
                </div>
              </div>
            ))}
            {batch.enrollments.length === 0 && (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No students enrolled yet.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="mb-3 text-base font-bold">
            Class Schedules ({batch.class_schedules.length})
          </h2>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {batch.class_schedules.map((cs) => (
              <div
                key={cs.id}
                className="flex items-center justify-between rounded-xl border border-border bg-background p-3 text-xs"
              >
                <div>
                  <p className="font-semibold">{cs.title}</p>
                  <p className="text-muted-foreground">
                    {formatTenantDateOnly(cs.schedule_date, tz)} • {cs.start_time}–
                    {cs.end_time}
                    {cs.coach ? ` • ${cs.coach.coach_name}` : ""}
                  </p>
                </div>
                <StatusBadge value={cs.session_status} />
              </div>
            ))}
            {batch.class_schedules.length === 0 && (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No classes scheduled yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
