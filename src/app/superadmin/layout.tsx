"use client";

import { PortalShell } from "@/components/layout/PortalShell";
import { PortalGuard } from "@/components/ui/PortalGuard";

export default function SuperadminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PortalShell>
      <PortalGuard allowedPortals={["SUPERADMIN"]}>{children}</PortalGuard>
    </PortalShell>
  );
}
