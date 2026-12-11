"use client";

import { cn } from "@/lib/api-client";

interface StatusBadgeProps {
  value: number | string;
  label?: string;
}

export function StatusBadge({ value, label }: StatusBadgeProps) {
  const normalized =
    typeof value === "number"
      ? value === 1
        ? "ACTIVE"
        : "INACTIVE"
      : String(value).toUpperCase();

  const text =
    label ??
    (typeof value === "number"
      ? value === 1
        ? "Active"
        : "Inactive"
      : normalized.replaceAll("_", " "));

  const colorClass = (() => {
    switch (normalized) {
      case "ACTIVE":
      case "COMPLETED":
      case "APPROVED":
      case "PAID":
      case "PRESENT":
      case "INCOME":
      case "LIVE":
      case "PUBLIC":
        return "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25";
      case "PENDING":
      case "SCHEDULED":
      case "PARTIAL":
      case "LATE":
      case "INSTALLMENT":
      case "SUBSCRIPTION":
      case "PRIVATE":
        return "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25";
      case "INACTIVE":
      case "REJECTED":
      case "CANCELLED":
      case "ABSENT":
      case "REFUND":
      case "EXPENSE":
      case "DROPPED":
      case "URGENT":
        return "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25";
      case "EXCUSED":
      case "ENDED":
      case "SINGLE":
      case "GROUP":
      default:
        return "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25";
    }
  })();

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        colorClass
      )}
    >
      {text.toLowerCase()}
    </span>
  );
}
