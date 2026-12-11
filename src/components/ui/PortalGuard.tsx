"use client";

import type { ReactNode } from "react";
import { ShieldAlert, Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AppProviders";
import type { PortalType } from "@prisma/client";

interface PortalGuardProps {
  allowedPortals?: PortalType[];
  requiredPermission?: string | string[];
  children: ReactNode;
}

export function PortalGuard({
  allowedPortals,
  requiredPermission,
  children,
}: PortalGuardProps) {
  const { session, isLoading, hasPermission } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-2xl border border-border bg-card p-8 text-center">
        <ShieldAlert className="h-10 w-10 text-rose-500" />
        <h2 className="mt-3 text-lg font-semibold text-foreground">
          Session Expired
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Please sign in again to access this module.
        </p>
      </div>
    );
  }

  if (allowedPortals && !allowedPortals.includes(session.activePortal)) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-2xl border border-border bg-card p-8 text-center">
        <ShieldAlert className="h-10 w-10 text-rose-500" />
        <h2 className="mt-3 text-lg font-semibold text-foreground">
          Portal Access Restricted
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your active portal ({session.activePortal}) cannot access this section.
        </p>
      </div>
    );
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-2xl border border-border bg-card p-8 text-center">
        <ShieldAlert className="h-10 w-10 text-amber-500" />
        <h2 className="mt-3 text-lg font-semibold text-foreground">
          Permission Denied
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your role ({session.activeRole.name}) does not have permission to view this page.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
