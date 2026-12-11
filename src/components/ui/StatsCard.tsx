"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/api-client";

interface StatsCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: ReactNode;
  accent?: "indigo" | "emerald" | "amber" | "rose";
}

export function StatsCard({
  title,
  value,
  subtitle,
  icon,
  accent = "indigo",
}: StatsCardProps) {
  const accentClasses = {
    indigo: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    rose: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  }[accent];

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-xs transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {title}
          </p>
          <p className="mt-2 truncate text-2xl font-bold tracking-tight text-foreground 2xl:text-3xl">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
        {icon && (
          <div
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
              accentClasses
            )}
          >
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}
