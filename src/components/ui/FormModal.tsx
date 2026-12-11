"use client";

import type { FormEvent, ReactNode } from "react";
import { X, Loader2 } from "lucide-react";
import { cn } from "@/lib/api-client";

interface FormModalProps {
  open: boolean;
  onClose: () => void;
  mode?: "create" | "edit" | "view";
  title: string;
  subtitle?: string;
  onSubmit?: (e: FormEvent) => void;
  submitLabel?: string;
  isSubmitting?: boolean;
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
  children: ReactNode;
  hideFooter?: boolean;
}

export function FormModal({
  open,
  onClose,
  mode = "create",
  title,
  subtitle,
  onSubmit,
  submitLabel,
  isSubmitting = false,
  size = "lg",
  children,
  hideFooter = false,
}: FormModalProps) {
  if (!open) return null;

  const sizeClass = {
    sm: "max-w-md",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
    "2xl": "max-w-6xl",
  }[size];

  const resolvedSubmitLabel =
    submitLabel ?? (mode === "edit" ? "Save Changes" : "Create");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-6">
      <div
        className={cn(
          "flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl",
          sizeClass
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-foreground">{title}</h2>
              <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                {mode}
              </span>
            </div>
            {subtitle && (
              <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        {onSubmit ? (
          <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
              {children}
            </div>
            {!hideFooter && (
              <div className="flex items-center justify-end gap-3 border-t border-border bg-muted/30 px-5 py-3.5 sm:px-6">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {resolvedSubmitLabel}
                </button>
              </div>
            )}
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
