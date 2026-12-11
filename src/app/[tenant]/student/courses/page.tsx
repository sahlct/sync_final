"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShoppingBag } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { FormModal } from "@/components/ui/FormModal";
import { formatMoney } from "@/lib/timezone";

interface CourseItem {
  id: string;
  course_name: string;
  category: string;
  description: string | null;
  price: string;
}

interface BatchItem {
  id: string;
  course_id: string;
  batch_name: string;
  batch_type: "GROUP" | "SINGLE";
  overall_price: string;
  offer_price: string | null;
  allowed_payment_methods: string[];
}

interface MyRegistration {
  id: string;
  approval_status: string;
  quoted_amount: string;
  selected_plan: string;
  selected_payment_method: string;
  course: { course_name: string };
  preferred_batch: { batch_name: string } | null;
  assigned_batch: { batch_name: string } | null;
}

export default function StudentCoursesPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const currency = session?.tenant?.currency ?? "USD";

  const [applyCourse, setApplyCourse] = useState<CourseItem | null>(null);
  const [preferredBatchId, setPreferredBatchId] = useState("");
  const [selectedPlan, setSelectedPlan] = useState("single");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [notes, setNotes] = useState("");

  const { data: coursesRes } = useQuery({
    queryKey: ["student", tenant, "courses-catalog"],
    queryFn: () =>
      apiRequest<CourseItem[]>(`/api/tenant/${tenant}/admin/courses?limit=100&status=1`),
  });

  const { data: batchesRes } = useQuery({
    queryKey: ["student", tenant, "course-batches", applyCourse?.id],
    enabled: !!applyCourse?.id,
    queryFn: () =>
      apiRequest<BatchItem[]>(
        `/api/tenant/${tenant}/admin/batches?course_id=${applyCourse!.id}&limit=100&status=1`
      ),
  });

  const { data: myRegsRes } = useQuery({
    queryKey: ["student", tenant, "my-registrations"],
    queryFn: () =>
      apiRequest<MyRegistration[]>(`/api/tenant/${tenant}/admin/registrations?limit=50`),
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/tenant/${tenant}/admin/registrations`, {
        method: "POST",
        body: JSON.stringify({
          course_id: applyCourse!.id,
          preferred_batch_id: preferredBatchId || null,
          selected_plan: selectedPlan,
          selected_payment_method: paymentMethod,
          notes,
        }),
      }),
    onSuccess: async (res) => {
      toast({
        title: "Registration submitted",
        description: res.message,
        variant: "success",
      });
      setApplyCourse(null);
      await queryClient.invalidateQueries({
        queryKey: ["student", tenant, "my-registrations"],
      });
    },
    onError: (err) => {
      toast({
        title: "Submission failed",
        description: err instanceof Error ? err.message : "Error applying",
        variant: "error",
      });
    },
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Courses & Enrollment"
        description="Browse academy courses and submit a registration request to join a batch."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(coursesRes?.data ?? []).map((c) => (
          <div
            key={c.id}
            className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold">{c.course_name}</h3>
                <span className="rounded-lg bg-indigo-500/10 px-2.5 py-0.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                  {c.category}
                </span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {c.description || "Structured sports training program."}
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-border pt-3">
              <span className="text-base font-bold">
                {formatMoney(c.price, currency)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setApplyCourse(c);
                  setPreferredBatchId("");
                  setSelectedPlan("single");
                  setPaymentMethod("cash");
                  setNotes("");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <ShoppingBag className="h-3.5 w-3.5" /> Enroll / Request
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* My Registration Requests */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-3 text-base font-bold">My Registration Requests</h2>
        <div className="space-y-2.5">
          {(myRegsRes?.data ?? []).map((r) => (
            <div
              key={r.id}
              className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-background p-3.5 text-xs sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-semibold">{r.course.course_name}</p>
                <p className="text-muted-foreground">
                  {r.assigned_batch
                    ? `Assigned Batch: ${r.assigned_batch.batch_name}`
                    : r.preferred_batch
                    ? `Requested: ${r.preferred_batch.batch_name}`
                    : "Pending batch assignment"}{" "}
                  • {r.selected_plan} ({r.selected_payment_method})
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-bold">
                  {formatMoney(r.quoted_amount, currency)}
                </span>
                <StatusBadge value={r.approval_status} />
              </div>
            </div>
          ))}
          {(myRegsRes?.data ?? []).length === 0 && (
            <p className="py-4 text-center text-xs text-muted-foreground">
              You have not submitted any registration requests yet.
            </p>
          )}
        </div>
      </div>

      <FormModal
        open={!!applyCourse}
        onClose={() => setApplyCourse(null)}
        mode="create"
        title={`Enroll in ${applyCourse?.course_name ?? ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          applyMutation.mutate();
        }}
        isSubmitting={applyMutation.isPending}
        submitLabel="Submit Request"
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Preferred Batch</label>
            <select
              value={preferredBatchId}
              onChange={(e) => setPreferredBatchId(e.target.value)}
              className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Let Admin Assign Best Batch</option>
              {(batchesRes?.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_name} ({b.batch_type}) —{" "}
                  {formatMoney(b.offer_price ?? b.overall_price, currency)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Fee Plan</label>
              <select
                value={selectedPlan}
                onChange={(e) => setSelectedPlan(e.target.value)}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value="single">Single Payment</option>
                <option value="installment">Installment</option>
                <option value="subscription">Subscription</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI (Concerto Vegaah)</option>
                <option value="card">Card (Stripe Connect)</option>
                <option value="emailmoney">Email Money (ZumRails)</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Notes (optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-border bg-background p-3 text-sm"
            />
          </div>
        </div>
      </FormModal>
    </div>
  );
}
