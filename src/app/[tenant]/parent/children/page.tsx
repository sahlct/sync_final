"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AppProviders";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatMoney } from "@/lib/timezone";
import type { ParentChildData } from "../dashboard/page";

export default function ParentChildrenPage() {
  const { tenant } = useParams<{ tenant: string }>();
  const { session } = useAuth();
  const currency = session?.tenant?.currency ?? "USD";

  const { data } = useQuery({
    queryKey: ["parent", tenant, "children"],
    queryFn: async () => {
      const res = await apiRequest<{ children: ParentChildData[] }>(
        `/api/tenant/${tenant}/parent/children`
      );
      return res.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Children"
        description="Complete details of your linked athletes, their courses, batches, venues, and fees."
      />
      <div className="space-y-4">
        {(data?.children ?? []).map((child) => (
          <div
            key={child.id}
            className="rounded-2xl border border-border bg-card p-5"
          >
            <h2 className="text-lg font-bold">{child.std_name}</h2>
            <p className="text-xs text-muted-foreground">
              {child.relationship} • {child.email} • {child.contact_no}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {child.enrollments.map((en) => (
                <div
                  key={en.id}
                  className="rounded-xl border border-border bg-background p-4 text-xs"
                >
                  <p className="text-sm font-bold">{en.batch.batch_name}</p>
                  <p className="text-muted-foreground">
                    {en.batch.course.course_name} •{" "}
                    {en.batch.venue?.venue_name ?? "No venue"}
                  </p>
                  <p className="mt-2">
                    Paid {formatMoney(en.paid_amount, currency)} of{" "}
                    {formatMoney(en.net_amount, currency)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
