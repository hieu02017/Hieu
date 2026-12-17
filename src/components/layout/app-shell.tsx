"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Lightbulb,
  PenTool,
  CalendarDays,
  Send,
  BarChart3,
  Mic2,
  Settings,
  Menu,
  X,
  Heart,
  Sparkles,
  Database,
  ShieldCheck,
  LogOut,
  Building2,
  Plus,
  Loader2,
  ClipboardCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { HealthResponse } from "@/lib/types";
import { Badge } from "@/components/ui/badge";

interface NavItem {
  id: string;
  href: string;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
  group: "operate" | "ai" | "system";
}

interface AuthMeState {
  initialized: boolean;
  user: {
    id: string;
    username: string;
    displayName: string;
    role: "admin" | "staff";
  } | null;
  isAdmin?: boolean;
  canPublish?: boolean;
  activeWorkspace: {
    id: string;
    name: string;
  } | null;
  workspaces: Array<{
    id: string;
    name: string;
    niche: string;
    canPublish: boolean;
  }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: "nav-overview",
    href: "/",
    label: "Overview",
    sublabel: "Tổng quan vận hành",
    icon: LayoutDashboard,
    group: "operate",
  },
  {
    id: "nav-publishing",
    href: "/publishing",
    label: "Publishing Center",
    sublabel: "Duyệt & đăng đa kênh",
    icon: Send,
    group: "operate",
  },
  {
    id: "nav-calendar",
    href: "/calendar",
    label: "Content Calendar",
    sublabel: "Lịch FB/IG/TT/Threads",
    icon: CalendarDays,
    group: "operate",
  },
  {
    id: "nav-timesheet",
    href: "/timesheet",
    label: "Chấm công Task",
    sublabel: "Tiến độ & công theo task",
    icon: ClipboardCheck,
    group: "operate",
  },
  {
    id: "nav-analytics",
    href: "/analytics",
    label: "Analytics",
    sublabel: "Hiệu suất bài đăng",
    icon: BarChart3,
    group: "operate",
  },
  {
    id: "nav-writer",
    href: "/writer",
    label: "AI Writer",
    sublabel: "Soạn bài & hỗ trợ AI",
    icon: PenTool,
    group: "ai",
  },
  {
    id: "nav-ideas",
    href: "/ideas",
    label: "Idea Generator",
    sublabel: "Gợi ý ý tưởng AI",
    icon: Lightbulb,
    group: "ai",
  },
  {
    id: "nav-brand-voice",
    href: "/brand-voice",
    label: "Brand Voice",
    sublabel: "Giọng thương hiệu",
    icon: Mic2,
    group: "ai",
  },
  {
    id: "nav-settings",
    href: "/settings",
    label: "Settings",
    sublabel: "Tài khoản, Team & API",
    icon: Settings,
    group: "system",
  },
];

const GROUP_LABELS: Record<NavItem["group"], string> = {
  operate: "Vận hành & đăng bài",
  ai: "Công cụ AI (Hỗ trợ)",
  system: "Hệ thống",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === "/login";

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [health, setHealth] = React.useState<HealthResponse | null>(null);
  const [auth, setAuth] = React.useState<AuthMeState | null>(null);
  const [authChecking, setAuthChecking] = React.useState(!isLoginPage);
  const [switchingWs, setSwitchingWs] = React.useState(false);

  React.useEffect(() => {
    if (isLoginPage) {
      return;
    }

    let active = true;
    Promise.all([
      fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/health", { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null),
    ])
      .then(([meData, healthData]) => {
        if (!active) return;
        if (!meData?.user) {
          router.replace("/login");
          return;
        }
        setAuth(meData);
        setHealth(healthData);
      })
      .catch(() => {
        if (active) router.replace("/login");
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });

    return () => {
      active = false;
    };
  }, [isLoginPage, pathname, router]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (authChecking || !auth?.user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAF9]">
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang xác thực phiên làm việc...
        </div>
      </div>
    );
  }

  const currentUser = auth.user;

  const handleSwitchWorkspace = async (workspaceId: string) => {
    if (!workspaceId || workspaceId === auth.activeWorkspace?.id) return;
    setSwitchingWs(true);
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (res.ok) {
        window.location.reload();
      }
    } finally {
      setSwitchingWs(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuth(null);
    router.replace("/login");
  };

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? NAV_ITEMS[0];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-15 items-center justify-between border-b border-stone-200 px-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 focus-visible:outline-none"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-pink-200 bg-pink-50 shadow-xs">
            <Heart className="h-4 w-4 fill-pink-500 text-pink-500" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight text-zinc-950">
              LOVELOCK Studio
            </div>
            <div className="text-[11px] text-zinc-500">
              Multi-Page Operations
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Đóng menu điều hướng"
          className="rounded-md p-1.5 text-zinc-500 hover:bg-stone-100 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Active Page / Workspace Switcher */}
      <div className="border-b border-stone-100 px-3 py-3">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            <Building2 className="h-3 w-3" />
            Page đang làm việc
          </span>
          {auth.isAdmin && (
            <Link
              href="/settings#workspaces-manager"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center gap-0.5 text-[10px] font-medium text-zinc-600 hover:text-zinc-950"
            >
              <Plus className="h-3 w-3" />
              Tạo Page
            </Link>
          )}
        </div>
        <select
          id="workspace-switcher-select"
          aria-label="Chuyển đổi Page / Workspace"
          disabled={switchingWs}
          value={auth.activeWorkspace?.id ?? ""}
          onChange={(e) => handleSwitchWorkspace(e.target.value)}
          className="h-9 w-full rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-xs font-medium text-zinc-900 focus-visible:outline-none focus-visible:border-zinc-400"
        >
          {auth.workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name}
            </option>
          ))}
        </select>
      </div>

      <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto px-3 py-3">
        {(["operate", "ai", "system"] as const).map((groupKey) => {
          const items = NAV_ITEMS.filter((i) => i.group === groupKey);
          return (
            <div
              key={groupKey}
              className={cn(
                "mb-4 last:mb-0",
                groupKey === "ai" &&
                  "rounded-xl border border-stone-200/80 bg-stone-50/60 p-2"
              )}
            >
              <div className="mb-1 flex items-center gap-1.5 px-2.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                {groupKey === "ai" && (
                  <Sparkles className="h-3 w-3 text-pink-500" />
                )}
                <span>{GROUP_LABELS[groupKey]}</span>
              </div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const isActive =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href);
                  const Icon = item.icon;
                  return (
                    <li key={item.id}>
                      <Link
                        id={item.id}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                          isActive
                            ? "bg-zinc-900 text-white font-medium shadow-xs"
                            : "text-zinc-600 hover:bg-stone-100 hover:text-zinc-950"
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0 transition-colors",
                            isActive
                              ? "text-white"
                              : "text-zinc-400 group-hover:text-zinc-700"
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Bottom Infrastructure & User Profile */}
      <div className="space-y-2 border-t border-stone-200 p-3">
        <Link
          href="/settings#system-health"
          onClick={() => setMobileOpen(false)}
          className="block rounded-lg border border-stone-200/80 bg-stone-50/80 p-2.5 transition-colors hover:border-stone-300 hover:bg-stone-100/70"
        >
          <div className="flex items-center justify-between text-xs font-medium text-zinc-800">
            <span className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-zinc-500" />
              Hạ tầng
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 font-mono text-[11px]",
                health?.services.database.connected
                  ? "text-emerald-700"
                  : "text-amber-700"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  health?.services.database.connected
                    ? "bg-emerald-500"
                    : "bg-amber-500"
                )}
              />
              {health?.services.database.connected
                ? `${health.services.database.latencyMs}ms`
                : "..."}
            </span>
          </div>
          <div className="mt-1.5 space-y-1 text-[11px] text-zinc-500">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    health?.services.aiProvider.verified
                      ? "bg-emerald-500"
                      : health?.services.aiProvider.configured
                        ? "bg-amber-500"
                        : "bg-stone-300"
                  )}
                />
                <span>AI Provider</span>
              </span>
              <span className="font-medium text-zinc-700">
                {health?.services.aiProvider.verified
                  ? "Verified"
                  : health?.services.aiProvider.configured
                    ? "Đã lưu"
                    : "Chưa cấu hình"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    (health?.services.metaThreads.connectedAccounts ?? 0) > 0
                      ? "bg-emerald-500"
                      : health?.services.metaThreads.appConfigured
                        ? "bg-amber-500"
                        : "bg-stone-300"
                  )}
                />
                <span>Threads Page này</span>
              </span>
              <span className="font-medium text-zinc-700">
                {(health?.services.metaThreads.connectedAccounts ?? 0) > 0
                  ? `${health?.services.metaThreads.connectedAccounts} tài khoản`
                  : "Chưa nối"}
              </span>
            </div>
          </div>
        </Link>

        {/* Signed-in User Bar */}
        <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-zinc-900">
                {currentUser.displayName}
              </span>
              <Badge
                variant={auth.isAdmin ? "default" : "secondary"}
                className="px-1.5 py-0 text-[10px]"
              >
                {auth.isAdmin ? "Admin" : "Nhân viên"}
              </Badge>
            </div>
            <div className="truncate font-mono text-[10px] text-zinc-400">
              @{currentUser.username}
            </div>
          </div>
          <button
            id="logout-btn"
            type="button"
            onClick={handleLogout}
            title="Đăng xuất"
            className="rounded-md p-1.5 text-zinc-400 hover:bg-stone-100 hover:text-zinc-900 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FAFAF9]">
      <aside className="hidden w-64 shrink-0 border-r border-stone-200 bg-white lg:fixed lg:inset-y-0 lg:left-0 lg:block">
        {renderSidebarContent()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/30 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] border-r border-stone-200 bg-white shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-15 items-center justify-between border-b border-stone-200 bg-[#FAFAF9]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              id="mobile-menu-toggle"
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
              className="rounded-lg border border-stone-200 bg-white p-1.5 text-zinc-700 hover:bg-stone-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <span>{currentNav.label}</span>
              <span className="hidden text-stone-300 sm:inline">/</span>
              <span className="hidden text-xs font-normal text-zinc-500 sm:inline">
                {auth.activeWorkspace?.name}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              title="Khóa API được mã hóa AES-256-GCM phía backend"
              className="hidden items-center gap-1.5 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-xs text-zinc-600 sm:flex"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>{auth.isAdmin ? "Admin" : "Nhân viên"}</span>
            </div>
            <Link
              href="/settings"
              id="header-settings-link"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-stone-50"
            >
              <Settings className="h-3.5 w-3.5 text-zinc-500" />
              <span>Cài đặt</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
