"use client";

import type { FormEvent, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn(sizeClass)}>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <DialogTitle>{title}</DialogTitle>
            <Badge className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
              {mode}
            </Badge>
          </div>
          {subtitle && <DialogDescription>{subtitle}</DialogDescription>}
        </DialogHeader>

        {onSubmit ? (
          <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
              {children}
            </div>
            {!hideFooter && (
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {resolvedSubmitLabel}
                </Button>
              </DialogFooter>
            )}
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            {children}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
