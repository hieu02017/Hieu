"use client";

import * as React from "react";
import {
  ClipboardCheck,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Download,
  CalendarDays,
  ExternalLink,
  Loader2,
  Sparkles,
  Users,
  SlidersHorizontal,
  Link2,
  ChevronLeft,
  ChevronRight,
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
import { Input, Label, Select } from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";
import {
  TASK_PLATFORM_LABELS,
  type TaskPlatform,
} from "@/lib/social/platforms";

interface DailyTaskItem {
  key: string;
  logId: string | null;
  templateId: string | null;
  isAdhoc: boolean;
  title: string;
  description: string;
  platform: TaskPlatform;
  targetCount: number;
  completedCount: number;
  isRequired: boolean;
  isCompleted: boolean;
  proofUrl: string;
  note: string;
  completedAt: string | null;
}

interface DailyResponse {
  date: string;
  workspace: { id: string; name: string };
  targetUser: { id: string; username: string; displayName: string; role: string };
  tasks: DailyTaskItem[];
  stats: {
    totalTasks: number;
    completedTasks: number;
    requiredTotal: number;
    requiredCompleted: number;
    completionPct: number;
    kpiMet: boolean;
  };
}

interface TemplateDTO {
  id: string;
  title: string;
  description: string;
  platform: TaskPlatform;
  targetCount: number;
  isRequired: boolean;
  sortOrder: number;
}

interface MonthlySummaryDTO {
  userId: string;
  username: string;
  displayName: string;
  role: string;
  activeDays: number;
  daysFullKpi: number;
  tasksCompleted: number;
  tasksExpected: number;
  totalUnitsCompleted: number;
  byPlatform: Record<string, number>;
  completionPct: number;
  pagesWorked: string[];
}

interface MonthlyDailyRecord {
  workDate: string;
  workspaceId: string;
  workspaceName: string;
  userId: string;
  username: string;
  displayName: string;
  completedTasks: number;
  totalTasks: number;
  unitsCompleted: number;
  kpiMet: boolean;
  tasks: Array<{
    id: string;
    title: string;
    platform: TaskPlatform;
    targetCount: number;
    completedCount: number;
    isRequired: boolean;
    isCompleted: boolean;
    proofUrl: string | null;
    note: string;
    completedAt: string | null;
  }>;
}

interface MonthlyResponse {
  month: string;
  isAdmin: boolean;
  staffSummaries: MonthlySummaryDTO[];
  dailyRecords: MonthlyDailyRecord[];
  availableUsers: Array<{
    id: string;
    username: string;
    displayName: string;
    role: string;
  }>;
  availableWorkspaces: Array<{ id: string; name: string }>;
}

const PLATFORM_BADGE_STYLES: Record<TaskPlatform, string> = {
  general: "bg-stone-100 text-zinc-700",
  threads: "bg-zinc-900 text-white",
  facebook: "bg-blue-600 text-white",
  instagram: "bg-pink-600 text-white",
  tiktok: "bg-teal-700 text-white",
};

function shiftDateString(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export default function TimesheetPage() {
  const { notify } = useToast();

  const [tab, setTab] = React.useState<"daily" | "monthly" | "templates">(
    "daily"
  );
  const [isAdmin, setIsAdmin] = React.useState(false);
  const [todayDate, setTodayDate] = React.useState("");
  const [workDate, setWorkDate] = React.useState("");
  const [selectedUserId, setSelectedUserId] = React.useState("");

  // Daily tasks state
  const [daily, setDaily] = React.useState<DailyResponse | null>(null);
  const [loadingDaily, setLoadingDaily] = React.useState(true);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);

  // Per-task local drafts (completedCount, proofUrl, note)
  const [taskDrafts, setTaskDrafts] = React.useState<
    Record<string, { completedCount: number; proofUrl: string; note: string }>
  >({});

  // Adhoc daily task form
  const [adhocTitle, setAdhocTitle] = React.useState("");
  const [adhocPlatform, setAdhocPlatform] =
    React.useState<TaskPlatform>("general");
  const [adhocTarget, setAdhocTarget] = React.useState(1);

  // Templates state (Admin)
  const [templates, setTemplates] = React.useState<TemplateDTO[]>([]);
  const [tplTitle, setTplTitle] = React.useState("");
  const [tplDesc, setTplDesc] = React.useState("");
  const [tplPlatform, setTplPlatform] =
    React.useState<TaskPlatform>("threads");
  const [tplTarget, setTplTarget] = React.useState(1);
  const [tplRequired, setTplRequired] = React.useState(true);
  const [savingTpl, setSavingTpl] = React.useState(false);

  // Monthly state
  const [month, setMonth] = React.useState("");
  const [monthlyWsFilter, setMonthlyWsFilter] = React.useState("all");
  const [monthlyUserFilter, setMonthlyUserFilter] = React.useState("all");
  const [monthly, setMonthly] = React.useState<MonthlyResponse | null>(null);
  const [loadingMonthly, setLoadingMonthly] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const now = new Date();
      const dateStr = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now);
      setTodayDate(dateStr);
      setWorkDate(dateStr);
      setMonth(dateStr.slice(0, 7));
    });
    return () => {
      active = false;
    };
  }, []);

  const loadDaily = React.useCallback(async (dateStr: string, uid: string) => {
    if (!dateStr) return;
    const qs = new URLSearchParams({ date: dateStr });
    if (uid) qs.set("userId", uid);
    const [dailyRes, tplRes, meRes] = await Promise.all([
      fetch(`/api/timesheet/daily?${qs.toString()}`, { cache: "no-store" }),
      fetch("/api/timesheet/templates", { cache: "no-store" }),
      fetch("/api/auth/me", { cache: "no-store" }),
    ]);
    const [dailyJson, tplJson, meJson] = await Promise.all([
      dailyRes.json(),
      tplRes.json(),
      meRes.json(),
    ]);
    return { dailyJson, tplJson, meJson };
  }, []);

  const hydrateDrafts = (d: DailyResponse) => {
    const draftMap: Record<
      string,
      { completedCount: number; proofUrl: string; note: string }
    > = {};
    for (const t of d.tasks) {
      draftMap[t.key] = {
        completedCount: t.completedCount,
        proofUrl: t.proofUrl ?? "",
        note: t.note ?? "",
      };
    }
    setTaskDrafts(draftMap);
  };

  React.useEffect(() => {
    if (!workDate) return;
    let active = true;
    loadDaily(workDate, selectedUserId)
      .then((res) => {
        if (!active || !res) return;
        setIsAdmin(Boolean(res.meJson?.isAdmin));
        if (res.dailyJson?.tasks) {
          const d = res.dailyJson as DailyResponse;
          setDaily(d);
          hydrateDrafts(d);
        }
        setTemplates((res.tplJson?.templates ?? []) as TemplateDTO[]);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingDaily(false);
      });
    return () => {
      active = false;
    };
  }, [workDate, selectedUserId, loadDaily]);

  const loadMonthly = React.useCallback(
    async (m: string, wsId: string, uid: string) => {
      if (!m) return null;
      const qs = new URLSearchParams({
        month: m,
        workspaceId: wsId,
        userId: uid,
      });
      const res = await fetch(`/api/timesheet/monthly?${qs.toString()}`, {
        cache: "no-store",
      });
      return (await res.json()) as MonthlyResponse;
    },
    []
  );

  React.useEffect(() => {
    if (!month) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoadingMonthly(true);
        return loadMonthly(month, monthlyWsFilter, monthlyUserFilter);
      })
      .then((data) => {
        if (active && data?.staffSummaries) {
          setMonthly(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingMonthly(false);
      });
    return () => {
      active = false;
    };
  }, [month, monthlyWsFilter, monthlyUserFilter, loadMonthly]);

  const refreshDaily = async () => {
    const res = await loadDaily(workDate, selectedUserId);
    if (!res) return;
    if (res.dailyJson?.tasks) {
      const d = res.dailyJson as DailyResponse;
      setDaily(d);
      hydrateDrafts(d);
    }
    setTemplates((res.tplJson?.templates ?? []) as TemplateDTO[]);
    if (month) {
      const mData = await loadMonthly(month, monthlyWsFilter, monthlyUserFilter);
      if (mData?.staffSummaries) setMonthly(mData);
    }
  };

  const handleSaveTask = async (
    task: DailyTaskItem,
    nextCompleted: boolean,
    overrideCount?: number
  ) => {
    setBusyKey(task.key);
    try {
      const draft = taskDrafts[task.key] ?? {
        completedCount: task.completedCount,
        proofUrl: task.proofUrl,
        note: task.note,
      };
      const resolvedCount =
        overrideCount !== undefined
          ? overrideCount
          : nextCompleted
            ? Math.max(draft.completedCount, task.targetCount)
            : 0;

      const res = await fetch("/api/timesheet/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_task",
          date: workDate,
          ...(task.logId ? { logId: task.logId } : {}),
          ...(task.templateId ? { templateId: task.templateId } : {}),
          isCompleted: nextCompleted,
          completedCount: resolvedCount,
          proofUrl: draft.proofUrl.trim() || null,
          note: draft.note.trim(),
          ...(selectedUserId ? { userId: selectedUserId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể cập nhật task.");
      await refreshDaily();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi cập nhật task",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddAdhocTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adhocTitle.trim()) return;
    setBusyKey("adhoc");
    try {
      const res = await fetch("/api/timesheet/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_adhoc_task",
          date: workDate,
          title: adhocTitle.trim(),
          platform: adhocPlatform,
          targetCount: adhocTarget,
          isRequired: false,
          ...(selectedUserId ? { userId: selectedUserId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể thêm task.");
      setAdhocTitle("");
      setAdhocTarget(1);
      notify({ type: "success", title: "Đã thêm task phát sinh trong ngày" });
      await refreshDaily();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi thêm task",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteAdhocTask = async (logId: string) => {
    setBusyKey(logId);
    try {
      await fetch("/api/timesheet/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_task_log",
          logId,
          ...(selectedUserId ? { userId: selectedUserId } : {}),
        }),
      });
      await refreshDaily();
    } finally {
      setBusyKey(null);
    }
  };

  const handleSeedPresetTemplates = async () => {
    setSavingTpl(true);
    try {
      const res = await fetch("/api/timesheet/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset: "social_starter" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tạo bộ task mẫu.");
      notify({
        type: "success",
        title: "Đã tạo bộ 5 Task mẫu cho Page này!",
        description: "Gồm Threads, Facebook, Instagram, TikTok và Trả lời inbox.",
      });
      await refreshDaily();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi tạo task mẫu",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingTpl(false);
    }
  };

  const handleAddTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTpl(true);
    try {
      const res = await fetch("/api/timesheet/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: tplTitle,
          description: tplDesc,
          platform: tplPlatform,
          targetCount: tplTarget,
          isRequired: tplRequired,
          sortOrder: templates.length + 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tạo task mẫu.");
      setTplTitle("");
      setTplDesc("");
      setTplTarget(1);
      notify({ type: "success", title: `Đã thêm task "${data.template.title}"` });
      await refreshDaily();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi tạo task mẫu",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    const res = await fetch(`/api/timesheet/templates/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      notify({ type: "info", title: "Đã xóa task mẫu khỏi Page" });
      await refreshDaily();
    }
  };

  const totalUnitsToday = React.useMemo(
    () =>
      (daily?.tasks ?? []).reduce(
        (sum, t) => sum + (t.completedCount || (t.isCompleted ? t.targetCount : 0)),
        0
      ),
    [daily]
  );

  const csvExportUrl = month
    ? `/api/timesheet/monthly?month=${encodeURIComponent(month)}&workspaceId=${encodeURIComponent(monthlyWsFilter)}&userId=${encodeURIComponent(monthlyUserFilter)}&format=csv`
    : "#";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Chấm công theo Task từng Page
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Page đang chọn:{" "}
            <strong className="text-zinc-900">
              {daily?.workspace.name || "..."}
            </strong>{" "}
            · Ghi nhận khối lượng công việc thực tế theo từng task (Threads, FB, IG, TikTok, vận hành) và tổng hợp tính công cuối tháng.
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            id="tab-daily-timesheet"
            size="sm"
            variant={tab === "daily" ? "default" : "outline"}
            onClick={() => setTab("daily")}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Tick Task hôm nay
          </Button>
          <Button
            id="tab-monthly-timesheet"
            size="sm"
            variant={tab === "monthly" ? "default" : "outline"}
            onClick={() => setTab("monthly")}
          >
            <Users className="h-3.5 w-3.5" />
            Tổng hợp công theo Task
          </Button>
          {isAdmin && (
            <Button
              id="tab-templates-timesheet"
              size="sm"
              variant={tab === "templates" ? "default" : "outline"}
              onClick={() => setTab("templates")}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Cài Task mẫu ({templates.length})
            </Button>
          )}
        </div>
      </div>

      {/* TAB 1: PURE TASK-BASED DAILY CHECKLIST */}
      {tab === "daily" && (
        <div className="space-y-4">
          {/* Date & Staff Control Bar */}
          <Card>
            <CardContent className="flex flex-wrap items-end justify-between gap-4 p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="work-date-input">Ngày thực hiện</Label>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Ngày trước"
                      onClick={() =>
                        workDate && setWorkDate(shiftDateString(workDate, -1))
                      }
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Input
                      id="work-date-input"
                      type="date"
                      value={workDate}
                      onChange={(e) => setWorkDate(e.target.value)}
                      className="w-40"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Ngày sau"
                      onClick={() =>
                        workDate && setWorkDate(shiftDateString(workDate, 1))
                      }
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                    {todayDate && workDate !== todayDate && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setWorkDate(todayDate)}
                      >
                        Hôm nay
                      </Button>
                    )}
                  </div>
                </div>

                {isAdmin && (monthly?.availableUsers?.length ?? 0) > 1 && (
                  <div className="space-y-1">
                    <Label htmlFor="daily-staff-select">Nhân viên</Label>
                    <Select
                      id="daily-staff-select"
                      value={selectedUserId}
                      onChange={(e) => setSelectedUserId(e.target.value)}
                    >
                      <option value="">Tài khoản của tôi</option>
                      {monthly?.availableUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.displayName} (@{u.username})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>

              {/* Compact Progress KPI */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline" className="font-mono">
                  {daily?.targetUser.displayName || "..."} (@
                  {daily?.targetUser.username || "..."})
                </Badge>
                <Badge variant="secondary" className="font-mono">
                  {daily?.stats.completedTasks ?? 0}/
                  {daily?.stats.totalTasks ?? 0} task (
                  {daily?.stats.completionPct ?? 0}%)
                </Badge>
                <Badge variant="outline" className="font-mono">
                  SL đã làm: {totalUnitsToday}
                </Badge>
                {daily?.stats.kpiMet && (
                  <Badge variant="success">Đạt đủ KPI Page</Badge>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Main Full-Width Task Checklist */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Danh sách Task của Page &ldquo;{daily?.workspace.name}&rdquo; — ngày{" "}
                    {workDate || "..."}
                  </CardTitle>
                  <CardDescription>
                    Tick hoàn thành, nhập số lượng bài/việc đã làm và dán link bài bằng chứng để tính công theo task.
                  </CardDescription>
                </div>
                <span className="font-mono text-xs text-zinc-500">
                  Bắt buộc: {daily?.stats.requiredCompleted ?? 0}/
                  {daily?.stats.requiredTotal ?? 0}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                <div
                  className="h-full rounded-full bg-pink-500 transition-all"
                  style={{ width: `${daily?.stats.completionPct ?? 0}%` }}
                />
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {loadingDaily ? (
                <div className="h-32 animate-pulse rounded-xl bg-stone-100" />
              ) : (daily?.tasks.length ?? 0) === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 p-6 text-center text-xs text-zinc-500">
                  <p className="font-medium text-zinc-800">
                    Page &ldquo;{daily?.workspace.name}&rdquo; chưa có danh sách Task mẫu.
                  </p>
                  <p className="mt-1">
                    Admin có thể bấm nút dưới để tạo nhanh 5 task chuẩn (Threads, FB, IG, TikTok, Inbox) hoặc mở tab Cài Task mẫu.
                  </p>
                  {isAdmin && (
                    <Button
                      id="seed-starter-tasks-btn"
                      size="sm"
                      className="mt-3"
                      onClick={handleSeedPresetTemplates}
                      disabled={savingTpl}
                    >
                      {savingTpl ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Tạo nhanh 5 Task mẫu Social cho Page này
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {daily?.tasks.map((task) => {
                    const draft = taskDrafts[task.key] ?? {
                      completedCount: task.completedCount,
                      proofUrl: task.proofUrl,
                      note: task.note,
                    };
                    const isBusy = busyKey === task.key;
                    return (
                      <div
                        key={task.key}
                        className={`rounded-xl border p-3.5 transition-colors ${
                          task.isCompleted
                            ? "border-emerald-200 bg-emerald-50/40"
                            : "border-stone-200 bg-white"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              handleSaveTask(task, !task.isCompleted)
                            }
                            disabled={isBusy}
                            className="mt-0.5 shrink-0 cursor-pointer text-zinc-400 hover:text-emerald-600"
                            aria-label={`Đánh dấu ${task.title}`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
                            ) : task.isCompleted ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                            ) : (
                              <Circle className="h-5 w-5" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-sm font-medium ${
                                    task.isCompleted
                                      ? "text-emerald-900 line-through"
                                      : "text-zinc-900"
                                  }`}
                                >
                                  {task.title}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    PLATFORM_BADGE_STYLES[task.platform]
                                  }`}
                                >
                                  {TASK_PLATFORM_LABELS[task.platform]}
                                </span>
                                <Badge variant="outline" className="font-mono text-[10px]">
                                  SL: {draft.completedCount}/{task.targetCount}
                                </Badge>
                                {task.isRequired && (
                                  <Badge variant="warning" className="text-[10px]">
                                    Bắt buộc
                                  </Badge>
                                )}
                              </div>

                              {task.isAdhoc && task.logId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteAdhocTask(task.logId!)
                                  }
                                  className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                  title="Xóa task phát sinh"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>

                            {task.description && (
                              <p className="text-xs text-zinc-500">
                                {task.description}
                              </p>
                            )}

                            <div className="grid gap-2 sm:grid-cols-12">
                              <div className="flex items-center gap-1.5 sm:col-span-2">
                                <span className="text-[11px] text-zinc-500">SL:</span>
                                <Input
                                  type="number"
                                  min={0}
                                  max={50}
                                  value={draft.completedCount}
                                  onChange={(e) =>
                                    setTaskDrafts((prev) => ({
                                      ...prev,
                                      [task.key]: {
                                        ...draft,
                                        completedCount: Number(e.target.value),
                                      },
                                    }))
                                  }
                                  className="h-8 text-xs font-mono"
                                />
                              </div>
                              <div className="relative sm:col-span-4">
                                <Link2 className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
                                <Input
                                  value={draft.proofUrl}
                                  onChange={(e) =>
                                    setTaskDrafts((prev) => ({
                                      ...prev,
                                      [task.key]: {
                                        ...draft,
                                        proofUrl: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="Link bài / bằng chứng (tùy chọn)"
                                  className="h-8 pl-8 text-xs"
                                />
                              </div>
                              <Input
                                value={draft.note}
                                onChange={(e) =>
                                  setTaskDrafts((prev) => ({
                                    ...prev,
                                    [task.key]: {
                                      ...draft,
                                      note: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="Ghi chú ngắn..."
                                className="h-8 text-xs sm:col-span-4"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs sm:col-span-2"
                                disabled={isBusy}
                                onClick={() => {
                                  const count = Math.max(
                                    draft.completedCount,
                                    task.targetCount
                                  );
                                  handleSaveTask(
                                    task,
                                    draft.completedCount > 0
                                      ? draft.completedCount >= task.targetCount
                                      : true,
                                    draft.completedCount > 0
                                      ? draft.completedCount
                                      : count
                                  );
                                }}
                              >
                                Lưu Task
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Ad-hoc Task */}
              <form
                onSubmit={handleAddAdhocTask}
                className="grid gap-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3 sm:grid-cols-12"
              >
                <Input
                  id="adhoc-task-title"
                  value={adhocTitle}
                  onChange={(e) => setAdhocTitle(e.target.value)}
                  placeholder="Thêm task phát sinh (VD: Quay clip TikTok trend, Thiết kế ảnh minigame)..."
                  className="bg-white sm:col-span-5"
                />
                <Select
                  value={adhocPlatform}
                  onChange={(e) =>
                    setAdhocPlatform(e.target.value as TaskPlatform)
                  }
                  className="bg-white sm:col-span-3"
                >
                  <option value="general">Chung</option>
                  <option value="threads">Threads</option>
                  <option value="facebook">Facebook</option>
                  <option value="instagram">Instagram</option>
                  <option value="tiktok">TikTok</option>
                </Select>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={adhocTarget}
                  onChange={(e) => setAdhocTarget(Number(e.target.value))}
                  className="bg-white font-mono sm:col-span-1"
                  title="Số lượng mục tiêu"
                />
                <Button
                  id="add-adhoc-task-btn"
                  type="submit"
                  size="sm"
                  variant="outline"
                  disabled={busyKey === "adhoc" || !adhocTitle.trim()}
                  className="sm:col-span-3"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm Task phát sinh
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: MONTHLY TASK-BASED SUMMARY & CSV EXPORT */}
      {tab === "monthly" && (
        <div className="space-y-6">
          {/* Filter Bar */}
          <Card>
            <CardContent className="flex flex-wrap items-end justify-between gap-3 p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="monthly-month-input">Tháng</Label>
                  <Input
                    id="monthly-month-input"
                    type="month"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="monthly-ws-select">Page / Workspace</Label>
                  <Select
                    id="monthly-ws-select"
                    value={monthlyWsFilter}
                    onChange={(e) => setMonthlyWsFilter(e.target.value)}
                  >
                    <option value="all">Tất cả Page</option>
                    {(monthly?.availableWorkspaces ?? []).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </Select>
                </div>
                {isAdmin && (
                  <div className="space-y-1">
                    <Label htmlFor="monthly-user-select">Nhân viên</Label>
                    <Select
                      id="monthly-user-select"
                      value={monthlyUserFilter}
                      onChange={(e) => setMonthlyUserFilter(e.target.value)}
                    >
                      <option value="all">Tất cả nhân viên</option>
                      {(monthly?.availableUsers ?? []).map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.displayName} (@{u.username})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>

              <a href={csvExportUrl}>
                <Button id="export-timesheet-csv-btn" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  Xuất Excel / CSV chi tiết Task ({month})
                </Button>
              </a>
            </CardContent>
          </Card>

          {/* Task-Based Staff Summary Table */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Tổng hợp khối lượng Task tháng {month}
              </CardTitle>
              <CardDescription>
                Chấm công thuần theo số Task &amp; số lượng đầu việc hoàn thành trên từng kênh (không tính giờ check-in/out).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingMonthly ? (
                <div className="h-24 animate-pulse rounded-lg bg-stone-100" />
              ) : (monthly?.staffSummaries.length ?? 0) === 0 ? (
                <p className="text-xs text-zinc-500">
                  Chưa có task nào được ghi nhận trong tháng {month}.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-zinc-500">
                        <th className="py-2 pr-3 font-medium">Nhân viên</th>
                        <th className="py-2 pr-3 font-medium">Page phụ trách</th>
                        <th className="py-2 pr-3 font-medium">Task xong</th>
                        <th className="py-2 pr-3 font-medium">Tổng SL bài/việc</th>
                        <th className="py-2 pr-3 font-medium">Theo kênh</th>
                        <th className="py-2 pr-3 font-medium">Ngày đủ KPI</th>
                        <th className="py-2 font-medium">Tỷ lệ %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {monthly?.staffSummaries.map((s) => (
                        <tr key={s.userId}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-zinc-900">
                              {s.displayName}
                            </div>
                            <div className="font-mono text-[11px] text-zinc-400">
                              @{s.username}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 text-zinc-600">
                            {s.pagesWorked.join(", ")}
                          </td>
                          <td className="py-2.5 pr-3 font-mono font-semibold text-zinc-900">
                            {s.tasksCompleted}/{s.tasksExpected}
                          </td>
                          <td className="py-2.5 pr-3 font-mono font-semibold text-pink-600">
                            {s.totalUnitsCompleted}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="flex flex-wrap gap-1">
                              {(
                                [
                                  ["threads", "TH"],
                                  ["facebook", "FB"],
                                  ["instagram", "IG"],
                                  ["tiktok", "TT"],
                                  ["general", "Khác"],
                                ] as const
                              )
                                .filter(([k]) => (s.byPlatform[k] ?? 0) > 0)
                                .map(([k, lbl]) => (
                                  <span
                                    key={k}
                                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                      PLATFORM_BADGE_STYLES[k]
                                    }`}
                                  >
                                    {lbl}: {s.byPlatform[k]}
                                  </span>
                                ))}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-emerald-700">
                            {s.daysFullKpi} ngày
                          </td>
                          <td className="py-2.5">
                            <Badge
                              variant={
                                s.completionPct >= 80
                                  ? "success"
                                  : s.completionPct >= 50
                                    ? "warning"
                                    : "secondary"
                              }
                              className="font-mono"
                            >
                              {s.completionPct}%
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Task Log Detail */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="h-4 w-4 text-zinc-500" />
                Nhật ký Task đã hoàn thành ({monthly?.dailyRecords.length ?? 0} phiên)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {(monthly?.dailyRecords.length ?? 0) === 0 ? (
                <p className="text-xs text-zinc-500">Chưa có bản ghi task chi tiết.</p>
              ) : (
                monthly?.dailyRecords.map((r) => (
                  <div
                    key={`${r.workDate}-${r.workspaceId}-${r.userId}`}
                    className="rounded-xl border border-stone-200 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-zinc-900">
                          {r.workDate}
                        </span>
                        <Badge variant="outline">{r.workspaceName}</Badge>
                        <span className="font-medium text-zinc-800">
                          {r.displayName} (@{r.username})
                        </span>
                        <Badge variant={r.kpiMet ? "success" : "secondary"}>
                          {r.completedTasks}/{r.totalTasks} task · SL:{" "}
                          {r.unitsCompleted}
                          {r.kpiMet ? " · Đạt KPI" : ""}
                        </Badge>
                      </div>
                    </div>
                    {r.tasks.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {r.tasks.map((t) => (
                          <div
                            key={t.id}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${
                              t.isCompleted
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-stone-200 bg-stone-50 text-zinc-500"
                            }`}
                          >
                            <span>{t.isCompleted ? "✓" : "○"}</span>
                            <span
                              className={`rounded px-1 py-0.2 text-[9px] font-semibold ${
                                PLATFORM_BADGE_STYLES[t.platform]
                              }`}
                            >
                              {TASK_PLATFORM_LABELS[t.platform]}
                            </span>
                            <span>{t.title}</span>
                            <span className="font-mono text-[10px] opacity-80">
                              ({t.completedCount}/{t.targetCount})
                            </span>
                            {t.proofUrl && (
                              <a
                                href={t.proofUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-blue-600 hover:underline"
                                title="Mở link bài bằng chứng"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: ADMIN PAGE TASK TEMPLATES */}
      {tab === "templates" && isAdmin && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="text-base">
                Thêm Task định kỳ cho Page &ldquo;{daily?.workspace.name}&rdquo;
              </CardTitle>
              <CardDescription>
                Mỗi Page có bộ đầu việc riêng. Nhân viên làm Page nào sẽ tick đúng danh sách task của Page đó để tính công.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddTemplate} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="tpl-title">Tên công việc / Task</Label>
                  <Input
                    id="tpl-title"
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                    placeholder="VD: Đăng 2 bài Threads, 1 Reels TikTok..."
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="tpl-desc">Mô tả / Yêu cầu (tùy chọn)</Label>
                  <Input
                    id="tpl-desc"
                    value={tplDesc}
                    onChange={(e) => setTplDesc(e.target.value)}
                    placeholder="VD: Up khung giờ 11h30 và 20h00, gắn hashtag"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="tpl-platform">Kênh áp dụng</Label>
                    <Select
                      id="tpl-platform"
                      value={tplPlatform}
                      onChange={(e) =>
                        setTplPlatform(e.target.value as TaskPlatform)
                      }
                    >
                      <option value="threads">Threads</option>
                      <option value="facebook">Facebook</option>
                      <option value="instagram">Instagram</option>
                      <option value="tiktok">TikTok</option>
                      <option value="general">Chung / Vận hành</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="tpl-target">Số lượng mục tiêu</Label>
                    <Input
                      id="tpl-target"
                      type="number"
                      min={1}
                      max={50}
                      value={tplTarget}
                      onChange={(e) => setTplTarget(Number(e.target.value))}
                    />
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={tplRequired}
                    onChange={(e) => setTplRequired(e.target.checked)}
                    className="accent-zinc-900"
                  />
                  Bắt buộc hoàn thành để tính đạt KPI
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    id="save-template-btn"
                    type="submit"
                    size="sm"
                    disabled={savingTpl}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm vào bộ Task Page này
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleSeedPresetTemplates}
                    disabled={savingTpl}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Nạp 5 Task mẫu nhanh
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-base">
                Bộ Task hiện tại của Page &ldquo;{daily?.workspace.name}&rdquo; (
                {templates.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {templates.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Chưa có task mẫu nào. Hãy thêm ở bên trái hoặc bấm &ldquo;Nạp 5 Task mẫu nhanh&rdquo;.
                </p>
              ) : (
                templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 p-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-zinc-900">
                          {tpl.title}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            PLATFORM_BADGE_STYLES[tpl.platform]
                          }`}
                        >
                          {TASK_PLATFORM_LABELS[tpl.platform]}
                        </span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          SL mục tiêu: x{tpl.targetCount}
                        </Badge>
                        {tpl.isRequired ? (
                          <Badge variant="warning" className="text-[10px]">
                            Bắt buộc
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">
                            Khuyến khích
                          </Badge>
                        )}
                      </div>
                      {tpl.description && (
                        <p className="text-zinc-500">{tpl.description}</p>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteTemplate(tpl.id)}
                      className="text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
