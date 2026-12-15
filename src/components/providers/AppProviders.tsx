"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { ThemeProvider } from "next-themes";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import type { PortalType } from "@prisma/client";
import type { SidebarNodeDTO } from "@/lib/rbac";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: "success" | "error" | "info";
}

interface ToastContextValue {
  toast: (item: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((item: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...item, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xl transition-all"
          >
            {t.variant === "success" && (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
            )}
            {t.variant === "error" && (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
            )}
            {t.variant === "info" && (
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />
            )}
            <div className="flex-1 text-sm">
              <p className="font-semibold text-foreground">{t.title}</p>
              {t.description && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                setToasts((prev) => prev.filter((item) => item.id !== t.id))
              }
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export interface AuthSessionState {
  user: {
    id: string;
    email: string;
    full_name: string;
    phone: string | null;
    avatar: string | null;
    is_superadmin: boolean;
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    logo: string | null;
    timezone: string;
    currency: string;
    country?: string | null;
  } | null;
  activePortal: PortalType;
  activeRole: {
    id: string;
    name: string;
    slug: string;
    portal_type: PortalType;
  };
  permissions: string[];
  profileIds: {
    studentId: string | null;
    coachId: string | null;
    parentId: string | null;
  };
  availableRoles: Array<{
    id: string;
    name: string;
    slug: string;
    portal_type: PortalType;
  }>;
  sidebar: SidebarNodeDTO[];
  cloudinaryCloudName?: string;
}

interface AuthContextValue {
  session: AuthSessionState | null;
  isLoading: boolean;
  hasPermission: (code: string | string[]) => boolean;
  refetchSession: () => Promise<void>;
  logout: (redirectTo?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  isLoading: true,
  hasPermission: () => false,
  refetchSession: async () => {},
  logout: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

function AuthProviderInner({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await apiRequest<AuthSessionState>("/api/auth/me");
      return res.data;
    },
    retry: false,
    staleTime: 60_000,
  });

  const hasPermission = useCallback(
    (code: string | string[]) => {
      if (!data?.permissions) return false;
      const list = Array.isArray(code) ? code : [code];
      return list.some((c) => data.permissions.includes(c));
    },
    [data]
  );

  const refetchSession = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const logout = useCallback(
    async (redirectTo?: string) => {
      const slug = data?.tenant?.slug;
      const fallback = slug ? `/${slug}/login` : "/login";
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      queryClient.clear();
      window.location.assign(redirectTo ?? fallback);
    },
    [data, queryClient]
  );

  return (
    <AuthContext.Provider
      value={{
        session: data ?? null,
        isLoading,
        hasPermission,
        refetchSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProviderInner>{children}</AuthProviderInner>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
