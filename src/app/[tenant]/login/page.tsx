"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  Building2,
  ChevronRight,
  GraduationCap,
  HeartHandshake,
  Loader2,
  Lock,
  Mail,
  Shield,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { CloudImage } from "@/components/ui/CloudImage";
import { useAuth, useToast } from "@/components/providers/AppProviders";
import { apiRequest } from "@/lib/api-client";
import type { PortalType } from "@prisma/client";

interface PublicTenantInfo {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  timezone: string;
  currency: string;
  city: string | null;
  country: string | null;
  cloudinaryCloudName?: string;
}

interface RoleOption {
  id: string;
  name: string;
  slug: string;
  portal_type: PortalType;
  description: string | null;
}

interface LoginResponseData {
  requiresRoleSelection: boolean;
  selectionToken?: string;
  redirectTo?: string;
  availableRoles?: RoleOption[];
}

const PORTAL_ICON: Record<PortalType, React.ComponentType<{ className?: string }>> = {
  SUPERADMIN: Shield,
  ADMIN: Shield,
  COACH: Award,
  STUDENT: GraduationCap,
  PARENT: HeartHandshake,
};

export default function TenantLoginPage() {
  const params = useParams<{ tenant: string }>();
  const tenantSlug = params.tenant;
  const { toast } = useToast();
  const { refetchSession } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [selectionToken, setSelectionToken] = useState<string | null>(null);
  const [availableRoles, setAvailableRoles] = useState<RoleOption[]>([]);

  const { data: tenantInfo, isLoading, isError } = useQuery({
    queryKey: ["tenant-public", tenantSlug],
    queryFn: async () => {
      const res = await apiRequest<PublicTenantInfo>(
        `/api/tenants/${tenantSlug}/public`
      );
      return res.data;
    },
    retry: false,
  });

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<LoginResponseData>(
        `/api/auth/tenant/${tenantSlug}/login`,
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        }
      );

      if (res.data.requiresRoleSelection) {
        setSelectionToken(res.data.selectionToken ?? null);
        setAvailableRoles(res.data.availableRoles ?? []);
        toast({
          title: "Multiple portals available",
          description: "Select which role portal you want to access.",
          variant: "info",
        });
        setSubmitting(false);
        return;
      }

      await refetchSession();
      toast({
        title: "Signed in",
        description: res.message,
        variant: "success",
      });
      if (res.data.redirectTo) {
        window.location.assign(res.data.redirectTo);
      }
    } catch (err) {
      toast({
        title: "Login failed",
        description: err instanceof Error ? err.message : "Invalid credentials",
        variant: "error",
      });
      setSubmitting(false);
    }
  }

  async function handleSelectRole(roleId: string) {
    if (!selectionToken) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ redirectTo: string }>(
        "/api/auth/select-role",
        {
          method: "POST",
          body: JSON.stringify({ selectionToken, roleId }),
        }
      );
      await refetchSession();
      toast({
        title: "Portal activated",
        description: res.message,
        variant: "success",
      });
      window.location.assign(res.data.redirectTo);
    } catch (err) {
      toast({
        title: "Selection failed",
        description: err instanceof Error ? err.message : "Could not enter portal",
        variant: "error",
      });
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-xl sm:p-8">
        {isLoading ? (
          <div className="flex flex-col items-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
            <p className="mt-3 text-sm text-muted-foreground">
              Loading organization...
            </p>
          </div>
        ) : isError || !tenantInfo ? (
          <div className="py-8 text-center">
            <Building2 className="mx-auto h-10 w-10 text-rose-500" />
            <h1 className="mt-3 text-xl font-bold text-foreground">
              Organization Not Found
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              No active academy matches slug{" "}
              <code className="font-mono text-foreground">{tenantSlug}</code>.
            </p>
          </div>
        ) : selectionToken ? (
          <div className="space-y-5">
            <div className="text-center">
              <h1 className="text-xl font-bold text-foreground">
                Choose Active Portal
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Your account has multiple roles in {tenantInfo.name}. Select one
                to continue:
              </p>
            </div>

            <div className="space-y-2.5">
              {availableRoles.map((role) => {
                const Icon = PORTAL_ICON[role.portal_type] ?? Shield;
                return (
                  <button
                    key={role.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSelectRole(role.id)}
                    className="flex w-full items-center justify-between rounded-2xl border border-border bg-background p-4 text-left transition hover:border-indigo-500 hover:bg-indigo-500/5 disabled:opacity-50"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {role.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {role.portal_type} Portal
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectionToken(null);
                setAvailableRoles([]);
              }}
              className="w-full text-center text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Use a different account
            </button>
          </div>
        ) : (
          <>
            <div className="mb-6 flex flex-col items-center text-center">
              {tenantInfo.logo ? (
                <CloudImage
                  src={tenantInfo.logo}
                  alt={tenantInfo.name}
                  width={128}
                  height={128}
                  cloudNameOverride={tenantInfo.cloudinaryCloudName}
                  className="h-14 w-14 rounded-2xl object-cover shadow-md"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-emerald-500 text-lg font-bold text-white shadow-md">
                  {tenantInfo.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground">
                {tenantInfo.name}
              </h1>
              <p className="mt-1 text-xs text-muted-foreground">
                {[tenantInfo.city, tenantInfo.country].filter(Boolean).join(", ") ||
                  "Sports Academy Portal"}{" "}
                • {tenantInfo.timezone}
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@academy.com"
                    className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm text-foreground focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm text-foreground focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Sign In to Portal
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
