"use client";

import * as React from "react";
import Link from "next/link";
import {
  RefreshCw,
  CheckCircle2,
  Circle,
  ArrowRight,
  Lightbulb,
  Clock,
  CalendarClock,
  CheckCheck,
  ShieldAlert,
  Database,
  Cpu,
  AtSign,
  Activity,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatRelativeTime } from "@/lib/utils";
import type { HealthResponse, OverviewResponse } from "@/lib/types";

const PIPELINE_STATES = [
  { key: "draft", label: "Draft", desc: "Bản nháp đang biên tập" },
  { key: "pending_approval", label: "Pending Approval", desc: "Chờ người dùng duyệt" },
  { key: "scheduled", label: "Scheduled", desc: "Đã lên lịch tự động" },
  { key: "publishing", label: "Publishing", desc: "Đang gọi Threads API" },
  { key: "published", label: "Published", desc: "Đã xuất bản thành công" },
  { key: "failed", label: "Failed", desc: "Gặp lỗi cần xử lý" },
] as const;

export default function OverviewPage() {
  const [overview, setOverview] = React.useState<OverviewResponse | null>(null);
  const [health, setHealth] = React.useState<HealthResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const fetchOverviewAndHealth = React.useCallback(async () => {
    const [ovRes, healthRes] = await Promise.all([
      fetch("/api/overview", { cache: "no-store" }),
      fetch("/api/health", { cache: "no-store" }),
    ]);
    if (!ovRes.ok) {
      const errBody = await ovRes.json().catch(() => ({}));
      throw new Error(errBody.error || "Không thể tải dữ liệu từ backend.");
    }
    const [ovData, healthData] = await Promise.all([
      ovRes.json() as Promise<OverviewResponse>,
      healthRes.json() as Promise<HealthResponse>,
    ]);
    return { ovData, healthData };
  }, []);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { ovData, healthData } = await fetchOverviewAndHealth();
      setOverview(ovData);
      setHealth(healthData);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Đã xảy ra lỗi không xác định."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchOverviewAndHealth]);

  React.useEffect(() => {
    let active = true;
    fetchOverviewAndHealth()
      .then(({ ovData, healthData }) => {
        if (!active) return;
        setOverview(ovData);
        setHealth(healthData);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Đã xảy ra lỗi không xác định."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchOverviewAndHealth]);

  const checklistItems = overview
    ? [
        {
          id: "step-workspace",
          title: "Thiết lập hồ sơ Workspace & chân dung độc giả",
          done: overview.readiness.workspaceProfileCompleted,
          detail: overview.readiness.workspaceProfileCompleted
            ? `Lĩnh vực: ${overview.workspace.niche}`
            : "Cung cấp lĩnh vực, độc giả mục tiêu và mục tiêu nội dung để AI nghiên cứu chính xác.",
          href: "/settings#workspace-profile",
        },
        {
          id: "step-ai",
          title: "Kết nối & xác thực AI Provider API Key",
          done: overview.readiness.aiProviderVerified,
          detail: overview.readiness.activeAiProvider
            ? `${overview.readiness.activeAiProvider.provider.toUpperCase()} · ${overview.readiness.activeAiProvider.model ?? ""} (${overview.readiness.activeAiProvider.status === "verified" ? "Đã xác thực" : "Chưa kiểm thử thành công"})`
            : "Hỗ trợ OpenAI, Anthropic Claude, Google Gemini hoặc OpenAI-Compatible endpoint.",
          href: "/settings#ai-provider",
        },
        {
          id: "step-meta",
          title: "Cấu hình Meta Threads Developer App (OAuth 2.0)",
          done: overview.readiness.metaAppConfigured,
          detail: overview.readiness.metaAppConfigured
            ? "Đã lưu App ID & App Secret mã hóa. Sẵn sàng kết nối OAuth tại Phase 5."
            : "Lưu App ID & App Secret chính thức từ Meta for Developers (không lưu mật khẩu tài khoản).",
          href: "/settings#meta-threads",
        },
        {
          id: "step-guardrails",
          title: "Kiểm tra chính sách kiểm duyệt & giới hạn Auto-Publish",
          done: true,
          detail: overview.workspace.autoPublishEnabled
            ? `Auto-Publish đang BẬT · Tối đa ${overview.workspace.autoPublishDailyLimit} bài/ngày (${overview.workspace.autoPublishWindowStart}–${overview.workspace.autoPublishWindowEnd}).`
            : "An toàn mặc định: Auto-Publish đang TẮT, mọi nội dung AI đều cần duyệt trước khi đăng.",
          href: "/settings#guardrails",
        },
      ]
    : [];

  const completedSteps = checklistItems.filter((i) => i.done).length;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            {overview?.workspace.name || "ThreadsFlow Studio"}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Trạng thái vận hành thực tế từ PostgreSQL, cấu hình tích hợp và quy trình kiểm duyệt nội dung Threads.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            id="refresh-overview-btn"
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={loading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Làm mới dữ liệu
          </Button>
          <Link href="/settings">
            <Button id="goto-settings-btn" size="sm">
              Cấu hình hệ thống
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={loadData}>
            Thử lại
          </Button>
        </div>
      )}

      {/* Live Infrastructure Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-stone-50">
                <Database className="h-4 w-4 text-zinc-700" />
              </div>
              <div>
                <div className="text-xs font-medium text-zinc-500">
                  PostgreSQL Database
                </div>
                <div className="mt-0.5 text-sm font-semibold text-zinc-900">
                  {loading
                    ? "Đang kiểm tra..."
                    : health?.services.database.connected
                      ? `${health.services.database.tablesReady}/${health.services.database.tablesExpected} bảng sẵn sàng`
                      : "Mất kết nối"}
                </div>
              </div>
            </div>
            {health && (
              <Badge
                variant={
                  health.services.database.connected ? "success" : "danger"
                }
                className="font-mono"
              >
                {health.services.database.connected
                  ? `${health.services.database.latencyMs}ms`
                  : "ERR"}
              </Badge>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-stone-50">
                <Cpu className="h-4 w-4 text-zinc-700" />
              </div>
              <div>
                <div className="text-xs font-medium text-zinc-500">
                  AI Provider Layer
                </div>
                <div className="mt-0.5 text-sm font-semibold text-zinc-900">
                  {loading
                    ? "Đang tải..."
                    : overview?.readiness.activeAiProvider
                      ? `${overview.readiness.activeAiProvider.provider.toUpperCase()} · ${overview.readiness.activeAiProvider.model}`
                      : "Chưa cấu hình API Key"}
                </div>
              </div>
            </div>
            <Badge
              variant={
                overview?.readiness.aiProviderVerified
                  ? "success"
                  : overview?.readiness.aiProviderConfigured
                    ? "warning"
                    : "secondary"
              }
            >
              {overview?.readiness.aiProviderVerified
                ? "Verified"
                : overview?.readiness.aiProviderConfigured
                  ? "Chưa test"
                  : "Chưa nối"}
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-stone-50">
                <AtSign className="h-4 w-4 text-zinc-700" />
              </div>
              <div>
                <div className="text-xs font-medium text-zinc-500">
                  Meta Threads API
                </div>
                <div className="mt-0.5 text-sm font-semibold text-zinc-900">
                  {loading
                    ? "Đang tải..."
                    : (overview?.readiness.connectedThreadsAccounts.length ??
                          0) > 0
                      ? `${overview?.readiness.connectedThreadsAccounts.length} tài khoản đã kết nối`
                      : overview?.readiness.metaAppConfigured
                        ? "App đã lưu · Chờ OAuth"
                        : "Chưa cấu hình App"}
                </div>
              </div>
            </div>
            <Badge
              variant={
                (overview?.readiness.connectedThreadsAccounts.length ?? 0) > 0
                  ? "success"
                  : overview?.readiness.metaAppConfigured
                    ? "warning"
                    : "secondary"
              }
            >
              {(overview?.readiness.connectedThreadsAccounts.length ?? 0) > 0
                ? "Connected"
                : "Chưa nối"}
            </Badge>
          </CardContent>
        </Card>
      </div>

      {/* Real Database KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Ý tưởng trong kho",
            value: overview?.metrics.totalIdeas ?? 0,
            hint: "Module A · content_ideas",
            icon: Lightbulb,
          },
          {
            label: "Chờ kiểm duyệt",
            value: overview?.metrics.postCounts.pending_approval ?? 0,
            hint: "Module E · pending_approval",
            icon: Clock,
          },
          {
            label: "Đã lên lịch đăng",
            value: overview?.metrics.postCounts.scheduled ?? 0,
            hint: "Module D · publish_jobs",
            icon: CalendarClock,
          },
          {
            label: "Đã xuất bản Threads",
            value: overview?.metrics.postCounts.published ?? 0,
            hint: "Module D · published",
            icon: CheckCheck,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-500">
                    {kpi.label}
                  </span>
                  <Icon className="h-4 w-4 text-zinc-400" />
                </div>
                <div className="mt-3 font-mono text-3xl font-semibold tracking-tight text-zinc-950">
                  {loading ? "—" : kpi.value}
                </div>
                <div className="mt-1 text-xs text-zinc-400">{kpi.hint}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Main Grid: Checklist + Pipeline + Audit Log */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Setup Checklist */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Checklist sẵn sàng vận hành</CardTitle>
                <CardDescription>
                  Kiểm tra trực tiếp từ cấu hình PostgreSQL & Vault mã hóa.
                </CardDescription>
              </div>
              <Badge variant="outline" className="font-mono">
                {completedSteps}/{checklistItems.length || 4}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {loading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-16 animate-pulse rounded-lg bg-stone-100"
                    />
                  ))}
                </div>
              ) : (
                checklistItems.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="group flex items-start justify-between gap-3 rounded-lg border border-stone-200/80 p-3.5 transition-colors hover:border-stone-300 hover:bg-stone-50/70"
                  >
                    <div className="flex items-start gap-3">
                      {item.done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-stone-300" />
                      )}
                      <div>
                        <div className="text-sm font-medium text-zinc-900">
                          {item.title}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">
                          {item.detail}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-zinc-300 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-700" />
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          {/* Content Pipeline */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Vòng đời bài viết (Content Pipeline)</CardTitle>
                <CardDescription>
                  Thống kê số lượng bài theo 6 trạng thái kiểm soát xuất bản.
                </CardDescription>
              </div>
              <Link href="/publishing">
                <Button variant="ghost" size="sm">
                  Publishing Center
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {PIPELINE_STATES.map((state) => {
                  const count =
                    overview?.metrics.postCounts[state.key] ?? 0;
                  return (
                    <div
                      key={state.key}
                      className="rounded-lg border border-stone-200/80 bg-stone-50/50 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-zinc-800">
                          {state.label}
                        </span>
                        <span className="font-mono text-sm font-semibold text-zinc-950">
                          {loading ? "—" : count}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-500">
                        {state.desc}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Audit Trail */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-zinc-500" />
                Nhật ký hoạt động (PostgreSQL)
              </CardTitle>
              <Badge variant="secondary" className="font-mono text-[11px]">
                Live
              </Badge>
            </div>
            <CardDescription>
              Ghi nhận mọi thay đổi cấu hình, kiểm thử API và quy trình nội dung.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-12 animate-pulse rounded-lg bg-stone-100"
                  />
                ))}
              </div>
            ) : !overview || overview.recentActivity.length === 0 ? (
              <div className="rounded-lg border border-dashed border-stone-200 p-6 text-center text-sm text-zinc-500">
                Chưa có sự kiện nào được ghi nhận.
              </div>
            ) : (
              <ol className="space-y-3">
                {overview.recentActivity.map((log) => (
                  <li
                    key={log.id}
                    className="border-b border-stone-100 pb-3 last:border-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-zinc-500">
                        {log.action}
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {formatRelativeTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-800">
                      {log.summary}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
