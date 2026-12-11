"use client";

import { PortalShell } from "@/components/layout/PortalShell";
import { PortalGuard } from "@/components/ui/PortalGuard";

export default function AdminPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PortalShell>
      <PortalGuard allowedPortals={["ADMIN"]}>{children}</PortalGuard>
    </PortalShell>
  );
}
