"use client";

import { PortalShell } from "@/components/layout/PortalShell";
import { PortalGuard } from "@/components/ui/PortalGuard";

export default function ParentPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PortalShell>
      <PortalGuard allowedPortals={["PARENT"]}>{children}</PortalGuard>
    </PortalShell>
  );
}
