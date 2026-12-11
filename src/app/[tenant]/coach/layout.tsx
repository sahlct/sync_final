"use client";

import { PortalShell } from "@/components/layout/PortalShell";
import { PortalGuard } from "@/components/ui/PortalGuard";

export default function CoachPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PortalShell>
      <PortalGuard allowedPortals={["COACH"]}>{children}</PortalGuard>
    </PortalShell>
  );
}
