"use client";

import { PortalShell } from "@/components/layout/PortalShell";
import { PortalGuard } from "@/components/ui/PortalGuard";

export default function StudentPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PortalShell>
      <PortalGuard allowedPortals={["STUDENT"]}>{children}</PortalGuard>
    </PortalShell>
  );
}
