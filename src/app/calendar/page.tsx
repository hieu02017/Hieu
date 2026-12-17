"use client";

import * as React from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  Trash2,
  AlertTriangle,
  PieChart,
  Loader2,
  PenTool,
  Send,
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
  getPlatformMeta,
  PLATFORM_LIST,
  type ContentPlatform,
} from "@/lib/social/platforms";

interface CalendarItem {
  id: string;
  kind: "idea" | "post";
  title: string;
  date: string;
  time: string | null;
  status: string;
  category: string | null;
  pillarId: string | null;
  platform?: ContentPlatform;
  contentFormat?: string;
}

interface PillarStat {
  id: string;
  name: string;
  description: string;
  targetRatioPct: number;
  actualPct: number;
  count: number;
  colorToken: string;
}

interface CalendarResponse {
  year: number;
  month: number;
  timezone: string;
  items: CalendarItem[];
  pillars: PillarStat[];
  duplicateAlerts: Array<{
    itemA: string;
    itemB: string;
    similarityPct: number;
  }>;
  strategySummary: {
    recommendedWeeklyFreq: number;
    scheduledThisMonth: number;
    totalCoveredTopics: number;
  };
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function buildMonthGrid(year: number, monthIndex: number) {
  const firstDay = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7;
  const cells: Array<{ day: number | null; dateStr: string | null }> = [];
  for (let i = 0; i < startOffset; i++) cells.push({ day: null, dateStr: null });
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ day: d, dateStr });
  }
  while (cells.length % 7 !== 0) cells.push({ day: null, dateStr: null });
  return cells;
}

export default function ContentCalendarPage() {
  const { notify } = useToast();

  const [viewDate, setViewDate] = React.useState<{
    year: number;
    month: number;
    todayStr: string;
  } | null>(null);
  const [selectedDayStr, setSelectedDayStr] = React.useState<string | null>(
    null
  );
  const [platformFilter, setPlatformFilter] = React.useState<
    "all" | ContentPlatform
  >("all");
  const [calData, setCalData] = React.useState<CalendarResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  // Pillar creation state
  const [pillarName, setPillarName] = React.useState("");
  const [pillarDesc, setPillarDesc] = React.useState("");
  const [pillarPct, setPillarPct] = React.useState(25);
  const [savingPillar, setSavingPillar] = React.useState(false);

  // AI Strategy Plan state
  const [horizonDays, setHorizonDays] = React.useState<"7" | "30" | "90">("7");
  const [postsPerWeek, setPostsPerWeek] = React.useState(5);
  const [focusNote, setFocusNote] = React.useState("");
  const [planning, setPlanning] = React.useState(false);
  const [planResult, setPlanResult] = React.useState<{
    strategyOverview: string;
    recommendedFrequency: string;
  } | null>(null);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const d = new Date();
      const todayStr = d.toISOString().slice(0, 10);
      setViewDate({
        year: d.getFullYear(),
        month: d.getMonth(),
        todayStr,
      });
      setSelectedDayStr(todayStr);
    });
    return () => {
      active = false;
    };
  }, []);

  const fetchCalendar = React.useCallback(async (year: number, month: number) => {
    const res = await fetch(`/api/calendar?year=${year}&month=${month}`, {
      cache: "no-store",
    });
    return (await res.json()) as CalendarResponse;
  }, []);

  React.useEffect(() => {
    if (!viewDate) return;
    let active = true;
    fetchCalendar(viewDate.year, viewDate.month)
      .then((data) => {
        if (active) setCalData(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [viewDate, fetchCalendar]);

  const reload = async () => {
    if (!viewDate) return;
    setCalData(await fetchCalendar(viewDate.year, viewDate.month));
  };

  const shiftMonth = (delta: number) => {
    if (!viewDate) return;
    const next = new Date(viewDate.year, viewDate.month + delta, 1);
    setViewDate({
      ...viewDate,
      year: next.getFullYear(),
      month: next.getMonth(),
    });
  };

  const handleAddPillar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pillarName.trim()) return;
    setSavingPillar(true);
    try {
      const res = await fetch("/api/pillars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: pillarName,
          description: pillarDesc,
          targetRatioPct: Number(pillarPct),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tạo Pillar.");
      setPillarName("");
      setPillarDesc("");
      setPillarPct(25);
      notify({
        type: "success",
        title: `Đã thêm Content Pillar "${data.pillar.name}"`,
      });
      await reload();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi tạo Pillar",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingPillar(false);
    }
  };

  const handleDeletePillar = async (id: string) => {
    const res = await fetch(`/api/pillars/${id}`, { method: "DELETE" });
    if (res.ok) {
      notify({ type: "info", title: "Đã xóa Content Pillar" });
      await reload();
    }
  };

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanning(true);
    try {
      const res = await fetch("/api/strategy/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          horizonDays,
          postsPerWeek: Number(postsPerWeek),
          focusNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tạo kế hoạch.");
      setPlanResult({
        strategyOverview: data.strategyOverview,
        recommendedFrequency: data.recommendedFrequency,
      });
      notify({
        type: "success",
        title: `Đã lập kế hoạch ${horizonDays} ngày (${data.createdCount} chủ đề)`,
        description: "Các mục đã được xếp thẳng lên Content Calendar.",
      });
      await reload();
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể chạy AI Strategy Planner",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setPlanning(false);
    }
  };

  const cells = React.useMemo(
    () => (viewDate ? buildMonthGrid(viewDate.year, viewDate.month) : []),
    [viewDate]
  );

  const monthLabel = viewDate
    ? new Date(viewDate.year, viewDate.month, 1).toLocaleDateString("vi-VN", {
        month: "long",
        year: "numeric",
      })
    : "Đang tải...";

  const itemsByDate = React.useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of calData?.items ?? []) {
      const itemPlat = item.platform ?? "threads";
      if (platformFilter !== "all" && itemPlat !== platformFilter) continue;
      const arr = map.get(item.date) ?? [];
      arr.push(item);
      map.set(item.date, arr);
    }
    return map;
  }, [calData, platformFilter]);

  const selectedDayItems = selectedDayStr
    ? itemsByDate.get(selectedDayStr) ?? []
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Content Calendar &amp; Strategy (Đa kênh)
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Quản lý lịch đăng Threads, Facebook, Instagram, TikTok, Content Pillars và tạo kế hoạch 7/30/90 ngày bằng AI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono">
            Tháng này: {calData?.strategySummary.scheduledThisMonth ?? 0} mục
          </Badge>
          <Badge variant="secondary" className="font-mono">
            Gợi ý: {calData?.strategySummary.recommendedWeeklyFreq ?? 5} bài/tuần
          </Badge>
          <Link href="/writer">
            <Button size="sm">
              <Plus className="h-3.5 w-3.5" />
              Lên bài FB / IG / TikTok / Threads
            </Button>
          </Link>
        </div>
      </div>

      {/* Platform Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setPlatformFilter("all")}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            platformFilter === "all"
              ? "bg-zinc-900 text-white"
              : "border border-stone-200 bg-white text-zinc-600 hover:bg-stone-50"
          }`}
        >
          Tất cả kênh
        </button>
        {PLATFORM_LIST.map((p) => {
          const active = platformFilter === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlatformFilter(p.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? p.badgeClass
                  : "border border-stone-200 bg-white text-zinc-600 hover:bg-stone-50"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${active ? "bg-white" : p.dotClass}`}
              />
              {p.shortLabel}
            </button>
          );
        })}
      </div>

      {/* AI Strategy Plan Generator (7 / 30 / 90 days) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-zinc-600" />
            Lập kế hoạch nội dung AI (7 / 30 / 90 ngày)
          </CardTitle>
          <CardDescription>
            Tự động phân bổ chủ đề theo Content Pillars, tránh lặp các bài đã đăng và xếp lịch trực tiếp lên Calendar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form
            onSubmit={handleGeneratePlan}
            className="grid gap-3 sm:grid-cols-12"
          >
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="plan-horizon">Chu kỳ</Label>
              <Select
                id="plan-horizon"
                value={horizonDays}
                onChange={(e) =>
                  setHorizonDays(e.target.value as "7" | "30" | "90")
                }
              >
                <option value="7">7 ngày</option>
                <option value="30">30 ngày</option>
                <option value="90">90 ngày</option>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="plan-freq">Tần suất/tuần</Label>
              <Select
                id="plan-freq"
                value={String(postsPerWeek)}
                onChange={(e) => setPostsPerWeek(Number(e.target.value))}
              >
                {[3, 5, 7, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} bài/tuần
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-5">
              <Label htmlFor="plan-focus">Trọng tâm chiến dịch (tùy chọn)</Label>
              <Input
                id="plan-focus"
                value={focusNote}
                onChange={(e) => setFocusNote(e.target.value)}
                placeholder="VD: Ra mắt khóa học, tăng tương tác buổi tối..."
              />
            </div>
            <div className="flex items-end sm:col-span-3">
              <Button
                id="generate-strategy-plan-btn"
                type="submit"
                disabled={planning}
                className="w-full"
              >
                {planning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {planning ? "Đang lập lịch..." : `Tạo lịch ${horizonDays} ngày`}
              </Button>
            </div>
          </form>

          {planResult && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs leading-relaxed text-emerald-900">
              <p className="font-semibold">{planResult.recommendedFrequency}</p>
              <p className="mt-1">{planResult.strategyOverview}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Main Calendar + Right Column (Day Detail + Pillars + Dedup Alerts) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 capitalize">
              <CalendarDays className="h-4 w-4 text-zinc-500" />
              {monthLabel}
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                aria-label="Tháng trước"
                onClick={() => shiftMonth(-1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Tháng sau"
                onClick={() => shiftMonth(1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-zinc-400">
              {WEEKDAYS.map((d) => (
                <div key={d} className="py-1.5">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell, idx) => {
                const dayItems = cell.dateStr
                  ? itemsByDate.get(cell.dateStr) ?? []
                  : [];
                const isToday =
                  cell.dateStr !== null && cell.dateStr === viewDate?.todayStr;
                const isSelected =
                  cell.dateStr !== null && cell.dateStr === selectedDayStr;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={cell.dateStr === null}
                    onClick={() => cell.dateStr && setSelectedDayStr(cell.dateStr)}
                    className={`min-h-[82px] rounded-lg border p-1.5 text-left align-top transition-colors ${
                      cell.day === null
                        ? "cursor-default border-transparent bg-stone-50/40"
                        : isSelected
                          ? "border-zinc-900 bg-zinc-900/[0.04] cursor-pointer"
                          : "border-stone-200/80 bg-white hover:border-stone-300 cursor-pointer"
                    }`}
                  >
                    {cell.day !== null && (
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] ${
                            isToday
                              ? "bg-zinc-900 font-semibold text-white"
                              : "text-zinc-600"
                          }`}
                        >
                          {cell.day}
                        </span>
                        {dayItems.length > 0 && (
                          <span className="font-mono text-[10px] font-medium text-zinc-500">
                            {dayItems.length}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="mt-1 space-y-0.5">
                      {dayItems.slice(0, 2).map((item) => {
                        const pMeta = getPlatformMeta(item.platform);
                        return (
                          <div
                            key={`${item.kind}-${item.id}`}
                            className={`truncate rounded px-1 py-0.5 text-[10px] font-medium ${
                              item.kind === "post"
                                ? pMeta.badgeClass
                                : "bg-stone-100 text-zinc-700"
                            }`}
                          >
                            {item.time ? `${item.time} ` : ""}
                            {item.title}
                          </div>
                        );
                      })}
                      {dayItems.length > 2 && (
                        <div className="px-1 text-[10px] text-zinc-400">
                          +{dayItems.length - 2} khác
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-4">
          {/* Selected Day Panel */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">
                Lịch ngày {selectedDayStr ?? "..."}
              </CardTitle>
              <CardDescription>
                {selectedDayItems.length} mục đã lên lịch
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {loading ? (
                <div className="h-16 animate-pulse rounded-lg bg-stone-100" />
              ) : selectedDayItems.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Chưa có bài viết hay ý tưởng nào cho ngày này.
                </p>
              ) : (
                selectedDayItems.map((item) => {
                  const pMeta = getPlatformMeta(item.platform);
                  return (
                    <div
                      key={`${item.kind}-${item.id}`}
                      className="rounded-lg border border-stone-200 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              item.kind === "post"
                                ? pMeta.badgeClass
                                : "bg-stone-100 text-zinc-700"
                            }`}
                          >
                            {item.kind === "post" ? pMeta.shortLabel : "Ý tưởng"}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-500">
                            {item.status}
                          </span>
                        </div>
                        {item.time && (
                          <span className="font-mono text-[11px] text-zinc-400">
                            {item.time}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 font-medium text-zinc-900">
                        {item.title}
                      </p>
                      <div className="mt-2">
                        {item.kind === "idea" ? (
                          <Link href={`/writer?ideaId=${item.id}`}>
                            <Button size="sm" variant="outline" className="h-7 text-xs">
                              <PenTool className="h-3 w-3" />
                              Viết bài
                            </Button>
                          </Link>
                        ) : (
                          <Link href="/publishing">
                            <Button size="sm" variant="outline" className="h-7 text-xs">
                              <Send className="h-3 w-3" />
                              Mở Publishing Center
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Content Pillars Manager */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <PieChart className="h-4 w-4 text-zinc-500" />
                Content Pillars (Mục tiêu vs Thực tế)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {(calData?.pillars ?? []).length > 0 && (
                <div className="space-y-2.5">
                  {calData?.pillars.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-lg border border-stone-200/80 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-zinc-900">
                          {p.name}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-zinc-500">
                            {p.actualPct}% / {p.targetRatioPct}%
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeletePillar(p.id)}
                            aria-label={`Xóa ${p.name}`}
                            className="rounded p-0.5 text-zinc-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className="h-full rounded-full bg-zinc-900 transition-all"
                          style={{ width: `${Math.min(100, p.actualPct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddPillar} className="space-y-2 border-t border-stone-100 pt-3">
                <div className="text-xs font-medium text-zinc-700">
                  Thêm trụ cột nội dung mới
                </div>
                <Input
                  id="pillar-name-input"
                  value={pillarName}
                  onChange={(e) => setPillarName(e.target.value)}
                  placeholder="VD: Kiến thức chuyên sâu / Góc nhìn cá nhân"
                  required
                />
                <div className="grid grid-cols-3 gap-2">
                  <Input
                    className="col-span-2"
                    value={pillarDesc}
                    onChange={(e) => setPillarDesc(e.target.value)}
                    placeholder="Mô tả ngắn..."
                  />
                  <Input
                    id="pillar-pct-input"
                    type="number"
                    min={5}
                    max={100}
                    value={pillarPct}
                    onChange={(e) => setPillarPct(Number(e.target.value))}
                    title="Tỷ lệ mục tiêu (%)"
                  />
                </div>
                <Button
                  id="add-pillar-btn"
                  type="submit"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={savingPillar}
                >
                  {savingPillar ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Thêm Content Pillar
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Topic Repetition Alerts */}
          {(calData?.duplicateAlerts ?? []).length > 0 && (
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm text-amber-900">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Cảnh báo chủ đề trùng lặp
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-amber-900">
                {calData?.duplicateAlerts.map((dup, i) => (
                  <div
                    key={i}
                    className="rounded-md border border-amber-200/80 bg-white p-2"
                  >
                    <span className="font-mono font-semibold">
                      Trùng {dup.similarityPct}%:
                    </span>{" "}
                    &ldquo;{dup.itemA}&rdquo; ↔ &ldquo;{dup.itemB}&rdquo;
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
