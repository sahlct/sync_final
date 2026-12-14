"use client";

import { Badge, type BadgeProps } from "@/components/ui/badge";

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

  const variant: BadgeProps["variant"] = (() => {
    switch (normalized) {
      case "ACTIVE":
      case "COMPLETED":
      case "APPROVED":
      case "PAID":
      case "PRESENT":
      case "INCOME":
      case "LIVE":
      case "PUBLIC":
        return "success";
      case "PENDING":
      case "SCHEDULED":
      case "PARTIAL":
      case "LATE":
      case "INSTALLMENT":
      case "SUBSCRIPTION":
      case "PRIVATE":
        return "warning";
      case "INACTIVE":
      case "REJECTED":
      case "CANCELLED":
      case "EXPIRED":
      case "ENDED":
      case "ABSENT":
      case "REFUND":
      case "EXPENSE":
      case "DROPPED":
      case "URGENT":
        return "destructive";
      default:
        return "default";
    }
  })();

  return (
    <Badge variant={variant} className="capitalize">
      {text.toLowerCase()}
    </Badge>
  );
}
