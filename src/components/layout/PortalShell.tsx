"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HeartHandshake,
  Layers,
  LayoutDashboard,
  List,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Repeat,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  UserCog,
  Users,
  Video,
  Wallet,
  X,
} from "lucide-react";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { CloudImage } from "@/components/ui/CloudImage";
import { cn, apiRequest } from "@/lib/api-client";
import type { SidebarNodeDTO } from "@/lib/rbac";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Building2,
  UserCog,
  BookOpen,
  List,
  FileText,
  Layers,
  CalendarClock,
  Wallet,
  Receipt,
  CalendarDays,
  GraduationCap,
  Users,
  ClipboardCheck,
  CalendarOff,
  CreditCard,
  Banknote,
  TrendingUp,
  FileBarChart2,
  BookSpreadsheet: FileSpreadsheet,
  CheckSquare,
  UserCheck,
  BarChart3,
  Award,
  HeartHandshake,
  MapPin,
  Video,
  MessageSquare,
  Bell,
  ShieldCheck,
};

function RenderIcon({
  name,
  className,
}: {
  name: string | null;
  className?: string;
}) {
  const IconComp = (name && ICON_MAP[name]) || LayoutDashboard;
  return <IconComp className={className} />;
}

function getLongestMatchingRoute(
  items: SidebarNodeDTO[],
  pathname: string
): string | null {
  const candidates: string[] = [];

  for (const item of items) {
    if (item.route_path) candidates.push(item.route_path);
    for (const child of item.children ?? []) {
      if (child.route_path) candidates.push(child.route_path);
    }
  }

  let best: string | null = null;
  for (const route of candidates) {
    const matches =
      pathname === route ||
      (route !== "/" && pathname.startsWith(`${route}/`));
    if (matches && (!best || route.length > best.length)) {
      best = route;
    }
  }
  return best;
}

export function PortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, isLoading, logout, refetchSession } = useAuth();
  const { toast } = useToast();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [flyoutGroup, setFlyoutGroup] = useState<{
    item: SidebarNodeDTO;
    top: number;
  } | null>(null);
  const [switchingRole, setSwitchingRole] = useState(false);

  const activeRoutePath = useMemo(
    () => getLongestMatchingRoute(session?.sidebar ?? [], pathname),
    [session?.sidebar, pathname]
  );

  const toggleGroup = (id: string, currentlyExpanded: boolean) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !currentlyExpanded }));
  };

  async function handleRoleSwitch(roleId: string) {
    if (!roleId || roleId === session?.activeRole.id) return;
    setSwitchingRole(true);
    try {
      const res = await apiRequest<{ redirectTo: string }>(
        "/api/auth/select-role",
        {
          method: "POST",
          body: JSON.stringify({ roleId }),
        }
      );
      await refetchSession();
      toast({
        title: "Portal switched",
        description: res.message,
        variant: "success",
      });
      window.location.assign(res.data.redirectTo);
    } catch (err) {
      toast({
        title: "Switch failed",
        description: err instanceof Error ? err.message : "Could not switch portal",
        variant: "error",
      });
      setSwitchingRole(false);
    }
  }

  const profileHref =
    session?.activePortal === "SUPERADMIN"
      ? "/superadmin/profile"
      : session?.tenant
      ? `/${session.tenant.slug}/${session.activePortal.toLowerCase()}/profile`
      : "/login";

  const notificationHref =
    session?.tenant && session.activePortal !== "SUPERADMIN"
      ? `/${session.tenant.slug}/${session.activePortal.toLowerCase()}/notifications`
      : undefined;

  const isMini = sidebarCollapsed && !mobileOpen;

  const renderSidebarItems = (items: SidebarNodeDTO[]) =>
    items.map((item) => {
      const hasChildren = item.children && item.children.length > 0;
      const isDirectActive =
        !!item.route_path && item.route_path === activeRoutePath;
      const isChildActive =
        hasChildren &&
        item.children.some(
          (c) => !!c.route_path && c.route_path === activeRoutePath
        );
      const isExpanded = expandedGroups[item.id] ?? isChildActive;

      if (hasChildren) {
        if (isMini) {
          return (
            <div key={item.id} className="relative flex justify-center">
              <button
                type="button"
                title={item.title}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setFlyoutGroup((prev) =>
                    prev?.item.id === item.id
                      ? null
                      : { item, top: Math.min(rect.top, window.innerHeight - 240) }
                  );
                }}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-xl transition",
                  isChildActive
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <RenderIcon name={item.icon} className="h-4.5 w-4.5 shrink-0" />
              </button>
            </div>
          );
        }

        return (
          <div key={item.id} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup(item.id, isExpanded)}
              className={cn(
                "flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition",
                isChildActive
                  ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <RenderIcon name={item.icon} className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.title}</span>
              </span>
              {isExpanded ? (
                <ChevronDown className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0" />
              )}
            </button>
            {isExpanded && (
              <div className="ml-4 space-y-1 border-l border-border pl-3">
                {item.children.map((child) => {
                  const childActive =
                    !!child.route_path && child.route_path === activeRoutePath;
                  return (
                    <Link
                      key={child.id}
                      href={child.route_path ?? "#"}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition",
                        childActive
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      <RenderIcon
                        name={child.icon}
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span className="truncate">{child.title}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      if (isMini) {
        return (
          <div key={item.id} className="flex justify-center">
            <Link
              href={item.route_path ?? "#"}
              title={item.title}
              onClick={() => {
                setMobileOpen(false);
                setFlyoutGroup(null);
              }}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl transition",
                isDirectActive
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <RenderIcon name={item.icon} className="h-4.5 w-4.5 shrink-0" />
            </Link>
          </div>
        );
      }

      return (
        <Link
          key={item.id}
          href={item.route_path ?? "#"}
          onClick={() => setMobileOpen(false)}
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
            isDirectActive
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <RenderIcon name={item.icon} className="h-4 w-4 shrink-0" />
          <span className="truncate">{item.title}</span>
        </Link>
      );
    });

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Collapsed Mode Flyout Backdrop & Menu */}
      {isMini && flyoutGroup && (
        <>
          <div
            className="fixed inset-0 z-40 hidden lg:block"
            onClick={() => setFlyoutGroup(null)}
          />
          <div
            style={{ top: Math.max(16, flyoutGroup.top) }}
            className="fixed left-[86px] z-50 hidden w-56 rounded-2xl border border-border bg-card p-2 shadow-2xl lg:block"
          >
            <p className="border-b border-border px-3 py-2 text-xs font-bold text-foreground">
              {flyoutGroup.item.title}
            </p>
            <div className="mt-1 space-y-1">
              {flyoutGroup.item.children.map((child) => {
                const childActive =
                  !!child.route_path && child.route_path === activeRoutePath;
                return (
                  <Link
                    key={child.id}
                    href={child.route_path ?? "#"}
                    onClick={() => setFlyoutGroup(null)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition",
                      childActive
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <RenderIcon name={child.icon} className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{child.title}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Left Sidebar (Independent Scroll Container) */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-full shrink-0 flex-col border-r border-border bg-card transition-all duration-200 lg:static lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          sidebarCollapsed ? "w-68 lg:w-20" : "w-68 2xl:w-72"
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-border px-4",
            sidebarCollapsed ? "lg:justify-center lg:px-2" : "justify-between"
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            {session?.tenant?.logo ? (
              <CloudImage
                src={session.tenant.logo}
                alt={session.tenant.name}
                width={72}
                height={72}
                className="h-9 w-9 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-emerald-500 font-bold text-white shadow-sm">
                S360
              </div>
            )}
            <div className={cn("min-w-0", sidebarCollapsed && "lg:hidden")}>
              <p className="truncate text-sm font-bold text-foreground">
                {session?.tenant?.name ?? "Sync360 Platform"}
              </p>
              <p className="truncate text-[11px] font-medium uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {session?.activePortal ?? "PORTAL"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Dynamic Sidebar Nav — Independently Scrollable */}
        <nav
          className={cn(
            "flex-1 space-y-1 overflow-y-auto py-4",
            sidebarCollapsed ? "lg:px-2 px-3" : "px-3"
          )}
        >
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-10 animate-pulse rounded-xl bg-muted"
                />
              ))}
            </div>
          ) : (
            renderSidebarItems(session?.sidebar ?? [])
          )}
        </nav>

        {/* Sidebar Footer */}
        <div className="shrink-0 border-t border-border p-3">
          <button
            type="button"
            onClick={() => logout()}
            title="Sign Out"
            className={cn(
              "flex w-full items-center rounded-xl py-2.5 text-sm font-medium text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400",
              sidebarCollapsed ? "lg:justify-center lg:px-0 px-3 gap-3" : "gap-3 px-3"
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={cn(sidebarCollapsed && "lg:hidden")}>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Right Column (Pinned Navbar + Independent Scrollable Main Content) */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Navbar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Desktop Icon-Only Sidebar Collapse Toggle */}
            <button
              type="button"
              onClick={() => {
                setSidebarCollapsed((v) => !v);
                setFlyoutGroup(null);
              }}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition hover:bg-muted lg:inline-flex"
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar to icons"}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            {session?.tenant && (
              <div className="hidden items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs text-muted-foreground sm:inline-flex">
                <Clock className="h-3.5 w-3.5 text-indigo-500" />
                <span>TZ: {session.tenant.timezone}</span>
                <span className="text-border">|</span>
                <span>{session.tenant.currency}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {/* Multi-role Portal Switcher */}
            {session && session.availableRoles.length > 1 && (
              <div className="flex items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 py-1">
                <Repeat className="h-3.5 w-3.5 text-indigo-500" />
                <select
                  value={session.activeRole.id}
                  disabled={switchingRole}
                  onChange={(e) => handleRoleSwitch(e.target.value)}
                  aria-label="Switch Portal Role"
                  className="bg-transparent text-xs font-medium text-foreground focus:outline-none"
                >
                  {session.availableRoles.map((r) => (
                    <option key={r.id} value={r.id} className="bg-card">
                      {r.name} ({r.portal_type})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {notificationHref && (
              <Link
                href={notificationHref}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition hover:bg-muted"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
              </Link>
            )}

            <ThemeToggle />

            {session && (
              <Link
                href={profileHref}
                className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-2.5 py-1.5 transition hover:bg-muted"
              >
                {session.user.avatar ? (
                  <CloudImage
                    src={session.user.avatar}
                    alt={session.user.full_name}
                    width={64}
                    height={64}
                    className="h-7 w-7 rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white">
                    {session.user.full_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="hidden text-left sm:block">
                  <p className="max-w-[140px] truncate text-xs font-semibold text-foreground">
                    {session.user.full_name}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {session.activeRole.name}
                  </p>
                </div>
              </Link>
            )}
          </div>
        </header>

        {/* Main Content Scroll Area — Independent from Sidebar Scroll */}
        <div className="flex-1 overflow-y-auto">
          <main className="mx-auto w-full max-w-[1920px] p-4 sm:p-6 lg:p-8 2xl:p-10">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
