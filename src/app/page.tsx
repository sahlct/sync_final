"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Shield, Trophy, Users, Video } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function HomePage() {
  const router = useRouter();
  const [slug, setSlug] = useState("apex-academy");

  function openTenantLogin(e: React.FormEvent) {
    e.preventDefault();
    const clean = slug.trim().toLowerCase();
    if (clean) router.push(`/${clean}/login`);
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-emerald-500 font-bold text-white shadow-sm">
              S360
            </div>
            <span className="text-lg font-bold tracking-tight">Sync360</span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              Superadmin Login
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-20">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              <Trophy className="h-3.5 w-3.5" /> Multi-Tenant Sports Academy Suite
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
              Run Every Academy, Batch, Athlete &amp; Parent in One Unified Platform.
            </h1>
            <p className="text-base text-muted-foreground sm:text-lg">
              Timezone-aware multi-tenant sports academy ERP with dynamic RBAC,
              5-section batch &amp; single-coaching builder, class schedules,
              attendance, fee collection, VisionLoop meetings, and mobile-ready APIs.
            </p>

            <form
              onSubmit={openTenantLogin}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:flex-row"
            >
              <div className="flex flex-1 items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
                <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="Enter academy slug (e.g. apex-academy)"
                  className="w-full bg-transparent text-sm focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                Open Academy Login
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {[
              {
                icon: Shield,
                title: "Superadmin & Dynamic RBAC",
                desc: "Provision tenant companies, custom timezones, granular module permissions & dynamic menus.",
              },
              {
                icon: Users,
                title: "4 Dedicated Portals",
                desc: "Admin, Coach, Athlete/Student, and Parent portals with multi-role selection at login.",
              },
              {
                icon: Trophy,
                title: "Group & 1-on-1 Batches",
                desc: "5-section setup covering syllabus, schedules, coaches, venues, fee plans & gateways.",
              },
              {
                icon: Video,
                title: "VisionLoop & Comms",
                desc: "Integrated video classes, categorized chat threads, and targeted notifications.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-border bg-card p-5 shadow-xs"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  <item.icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-bold">{item.title}</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
