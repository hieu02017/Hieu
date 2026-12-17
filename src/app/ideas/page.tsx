"use client";

import * as React from "react";
import Link from "next/link";
import {
  Sparkles,
  Plus,
  Search,
  Trash2,
  Bookmark,
  Archive,
  PenTool,
  Calendar,
  Loader2,
  AlertCircle,
  TrendingUp,
  X,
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
import {
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";

interface ContentIdeaDTO {
  id: string;
  pillarId: string | null;
  title: string;
  category:
    | "viral"
    | "educational"
    | "personal_branding"
    | "engagement"
    | "storytelling"
    | "controversial"
    | "trend";
  insight: string;
  targetAudience: string;
  angle: string;
  suggestedHook: string;
  goal: string;
  format: "short_post" | "long_post" | "thread_chain";
  scoreNovelty: number;
  scoreEngagement: number;
  scoreBrandFit: number;
  scoreShareability: number;
  scoreOverall: number;
  sourceContext: string | null;
  scheduledDate: string | null;
  status: "new" | "saved" | "scheduled" | "converted" | "archived";
  createdAt: string;
}

interface PillarOption {
  id: string;
  name: string;
}

const CATEGORY_META: Record<
  ContentIdeaDTO["category"],
  { label: string; short: string }
> = {
  viral: { label: "Viral Content", short: "Viral" },
  educational: { label: "Educational Content", short: "Educational" },
  personal_branding: { label: "Personal Branding", short: "Branding" },
  engagement: { label: "Engagement Content", short: "Engagement" },
  storytelling: { label: "Storytelling", short: "Storytelling" },
  controversial: { label: "Controversial Discussion", short: "Controversial" },
  trend: { label: "Trend Content", short: "Trend" },
};

const FORMAT_LABELS: Record<ContentIdeaDTO["format"], string> = {
  short_post: "Bài ngắn",
  long_post: "Bài dài",
  thread_chain: "Chuỗi Thread",
};

const STATUS_LABELS: Record<ContentIdeaDTO["status"], string> = {
  new: "Mới tạo",
  saved: "Đã lưu",
  scheduled: "Đã xếp lịch",
  converted: "Đã viết bài",
  archived: "Lưu trữ",
};

export default function IdeaGeneratorPage() {
  const { notify } = useToast();

  const [ideas, setIdeas] = React.useState<ContentIdeaDTO[]>([]);
  const [pillars, setPillars] = React.useState<PillarOption[]>([]);
  const [workspaceHint, setWorkspaceHint] = React.useState({
    niche: "",
    targetAudience: "",
    contentGoals: "",
  });
  const [aiConfigured, setAiConfigured] = React.useState<boolean | null>(null);
  const [loading, setLoading] = React.useState(true);

  // Filters
  const [filterCategory, setFilterCategory] = React.useState("all");
  const [filterStatus, setFilterStatus] = React.useState("all");
  const [searchQuery, setSearchQuery] = React.useState("");

  // AI Generator state
  const [topicFocus, setTopicFocus] = React.useState("");
  const [selectedCategories, setSelectedCategories] = React.useState<
    ContentIdeaDTO["category"][]
  >([]);
  const [count, setCount] = React.useState(5);
  const [cadence, setCadence] = React.useState<
    "none" | "daily" | "weekly" | "monthly"
  >("weekly");
  const [selectedPillarId, setSelectedPillarId] = React.useState("");
  const [includeTrends, setIncludeTrends] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);

  // Manual Idea modal/drawer
  const [showManualForm, setShowManualForm] = React.useState(false);
  const [manualTitle, setManualTitle] = React.useState("");
  const [manualCategory, setManualCategory] =
    React.useState<ContentIdeaDTO["category"]>("viral");
  const [manualFormat, setManualFormat] =
    React.useState<ContentIdeaDTO["format"]>("short_post");
  const [manualHook, setManualHook] = React.useState("");
  const [manualInsight, setManualInsight] = React.useState("");
  const [manualAudience, setManualAudience] = React.useState("");
  const [manualAngle, setManualAngle] = React.useState("");
  const [manualGoal, setManualGoal] = React.useState("");
  const [manualDate, setManualDate] = React.useState("");
  const [savingManual, setSavingManual] = React.useState(false);

  const fetchIdeas = React.useCallback(async () => {
    const params = new URLSearchParams();
    if (filterCategory !== "all") params.set("category", filterCategory);
    if (filterStatus !== "all") params.set("status", filterStatus);
    if (searchQuery.trim()) params.set("q", searchQuery.trim());

    const [ideasRes, healthRes] = await Promise.all([
      fetch(`/api/ideas?${params.toString()}`, { cache: "no-store" }),
      fetch("/api/health", { cache: "no-store" }),
    ]);

    const [ideasJson, healthJson] = await Promise.all([
      ideasRes.json(),
      healthRes.json(),
    ]);

    return { ideasJson, healthJson };
  }, [filterCategory, filterStatus, searchQuery]);

  React.useEffect(() => {
    let active = true;
    fetchIdeas()
      .then(({ ideasJson, healthJson }) => {
        if (!active) return;
        setIdeas(ideasJson.ideas ?? []);
        setPillars(ideasJson.pillars ?? []);
        if (ideasJson.workspace) {
          setWorkspaceHint({
            niche: ideasJson.workspace.niche ?? "",
            targetAudience: ideasJson.workspace.targetAudience ?? "",
            contentGoals: ideasJson.workspace.contentGoals ?? "",
          });
        }
        setAiConfigured(Boolean(healthJson?.services?.aiProvider?.configured));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchIdeas]);

  const reload = async () => {
    setLoading(true);
    try {
      const { ideasJson, healthJson } = await fetchIdeas();
      setIdeas(ideasJson.ideas ?? []);
      setPillars(ideasJson.pillars ?? []);
      setAiConfigured(Boolean(healthJson?.services?.aiProvider?.configured));
    } finally {
      setLoading(false);
    }
  };

  const toggleCategory = (cat: ContentIdeaDTO["category"]) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleGenerateAI = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await fetch("/api/ideas/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topicFocus,
          categories: selectedCategories,
          count,
          cadence,
          pillarId: selectedPillarId || null,
          includeTrends,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể sinh ý tưởng bằng AI.");
      }
      notify({
        type: "success",
        title: `Đã tạo ${data.ideas?.length ?? 0} ý tưởng mới`,
        description: data.trendNote || `Model: ${data.providerUsed}`,
      });
      setTopicFocus("");
      await reload();
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể chạy AI Idea Generator",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingManual(true);
    try {
      const res = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: manualTitle,
          category: manualCategory,
          format: manualFormat,
          suggestedHook: manualHook,
          insight: manualInsight,
          targetAudience:
            manualAudience || workspaceHint.targetAudience || "Độc giả Threads",
          angle: manualAngle,
          goal: manualGoal || workspaceHint.contentGoals || "Tăng tương tác",
          pillarId: selectedPillarId || null,
          scheduledDate: manualDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể tạo ý tưởng.");
      }
      notify({
        type: "success",
        title: "Đã lưu ý tưởng vào PostgreSQL",
        description: data.idea.title,
      });
      setManualTitle("");
      setManualHook("");
      setManualInsight("");
      setManualAngle("");
      setManualGoal("");
      setManualDate("");
      setShowManualForm(false);
      await reload();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi lưu ý tưởng",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingManual(false);
    }
  };

  const updateIdea = async (
    id: string,
    payload: Partial<Pick<ContentIdeaDTO, "status" | "scheduledDate">>
  ) => {
    try {
      const res = await fetch(`/api/ideas/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Cập nhật thất bại.");
      }
      await reload();
    } catch (err) {
      notify({
        type: "error",
        title: "Cập nhật thất bại",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    }
  };

  const deleteIdea = async (id: string) => {
    try {
      const res = await fetch(`/api/ideas/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa thất bại.");
      setIdeas((prev) => prev.filter((i) => i.id !== id));
      notify({ type: "info", title: "Đã xóa ý tưởng" });
    } catch {
      notify({ type: "error", title: "Không thể xóa ý tưởng" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            AI Idea Generator
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Đề xuất ý tưởng theo 7 nhóm nội dung, tổng hợp xu hướng công khai, chống trùng lặp và chấm điểm 4 chiều.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {ideas.length} ý tưởng
          </Badge>
          <Button
            id="toggle-manual-idea-btn"
            variant="outline"
            size="sm"
            onClick={() => setShowManualForm((v) => !v)}
          >
            {showManualForm ? (
              <X className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {showManualForm ? "Đóng form" : "Tạo ý tưởng thủ công"}
          </Button>
        </div>
      </div>

      {aiConfigured === false && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Chưa cấu hình AI Provider Key:</strong> Bạn cần thêm khóa
              OpenAI / Anthropic / Gemini trong Settings để chạy nút{" "}
              <em>Sinh ý tưởng bằng AI</em>. Bạn vẫn có thể dùng{" "}
              <strong>Tạo ý tưởng thủ công</strong> để lưu trữ, xếp lịch và thử
              toàn bộ quy trình ngay lập tức.
            </span>
          </div>
          <Link href="/settings#ai-provider" className="shrink-0">
            <Button size="sm" variant="outline">
              Cấu hình AI Key
            </Button>
          </Link>
        </div>
      )}

      {/* AI Generation Panel */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-zinc-600" />
            Sinh bộ ý tưởng tự động bằng AI
          </CardTitle>
          <CardDescription>
            Tự động đọc hồ sơ Workspace (Lĩnh vực:{" "}
            <strong>{workspaceHint.niche || "chưa đặt"}</strong>) và loại trừ
            các ý tưởng đã có trong PostgreSQL để tìm góc khai thác mới.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerateAI} className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-1.5 lg:col-span-6">
                <Label htmlFor="idea-topic-focus">
                  Chủ đề trọng tâm / Từ khóa đợt này
                </Label>
                <Input
                  id="idea-topic-focus"
                  value={topicFocus}
                  onChange={(e) => setTopicFocus(e.target.value)}
                  placeholder="VD: Cung Xử Nữ Gen Z, Xây dựng sản phẩm AI solo, Tâm lý hẹn hò..."
                />
              </div>
              <div className="space-y-1.5 lg:col-span-2">
                <Label htmlFor="idea-count">Số lượng ý tưởng</Label>
                <Select
                  id="idea-count"
                  value={String(count)}
                  onChange={(e) => setCount(Number(e.target.value))}
                >
                  {[3, 5, 7, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} ý tưởng
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5 lg:col-span-2">
                <Label htmlFor="idea-cadence">Xếp lịch tự động</Label>
                <Select
                  id="idea-cadence"
                  value={cadence}
                  onChange={(e) =>
                    setCadence(
                      e.target.value as "none" | "daily" | "weekly" | "monthly"
                    )
                  }
                >
                  <option value="none">Không xếp ngày</option>
                  <option value="daily">Theo ngày (1 ngày/bài)</option>
                  <option value="weekly">Theo tuần (2 ngày/bài)</option>
                  <option value="monthly">Theo tháng (3 ngày/bài)</option>
                </Select>
              </div>
              <div className="space-y-1.5 lg:col-span-2">
                <Label htmlFor="idea-pillar">Content Pillar</Label>
                <Select
                  id="idea-pillar"
                  value={selectedPillarId}
                  onChange={(e) => setSelectedPillarId(e.target.value)}
                >
                  <option value="">Tự do</option>
                  {pillars.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-zinc-600">
                Chọn nhóm nội dung ưu tiên (để trống = phân bổ cả 7 nhóm):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  Object.keys(CATEGORY_META) as ContentIdeaDTO["category"][]
                ).map((cat) => {
                  const active = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-zinc-900 bg-zinc-900 text-white"
                          : "border-stone-200 bg-white text-zinc-600 hover:bg-stone-50"
                      }`}
                    >
                      {CATEGORY_META[cat].label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-stone-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-600">
                <input
                  type="checkbox"
                  checked={includeTrends}
                  onChange={(e) => setIncludeTrends(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-zinc-900"
                />
                <TrendingUp className="h-3.5 w-3.5 text-zinc-500" />
                Tham khảo tin tức xu hướng công khai hợp pháp (Google News RSS)
              </label>
              <Button
                id="generate-ideas-btn"
                type="submit"
                disabled={generating}
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {generating ? "Đang nghiên cứu & chấm điểm..." : "Sinh ý tưởng bằng AI"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Manual Idea Drawer */}
      {showManualForm && (
        <Card className="border-zinc-300">
          <CardHeader>
            <CardTitle>Tạo ý tưởng thủ công (Lưu trực tiếp PostgreSQL)</CardTitle>
            <CardDescription>
              Đầy đủ 7 trường tiêu chuẩn để đưa thẳng sang AI Writer hoặc Content Calendar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateManual} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="manual-idea-title">Tiêu đề ý tưởng</Label>
                  <Input
                    id="manual-idea-title"
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="VD: Vì sao người cầu toàn hay trì hoãn dự án cá nhân?"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-idea-category">Nhóm nội dung</Label>
                  <Select
                    id="manual-idea-category"
                    value={manualCategory}
                    onChange={(e) =>
                      setManualCategory(
                        e.target.value as ContentIdeaDTO["category"]
                      )
                    }
                  >
                    {(
                      Object.keys(CATEGORY_META) as ContentIdeaDTO["category"][]
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-idea-hook">Câu Hook mở đầu đề xuất</Label>
                <Input
                  id="manual-idea-hook"
                  value={manualHook}
                  onChange={(e) => setManualHook(e.target.value)}
                  placeholder="VD: Không phải bạn lười. Bạn chỉ đang sợ phiên bản đầu tiên không hoàn hảo như trong đầu."
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-idea-insight">Insight cốt lõi</Label>
                  <Textarea
                    id="manual-idea-insight"
                    value={manualInsight}
                    onChange={(e) => setManualInsight(e.target.value)}
                    placeholder="Sự thật tâm lý hoặc vấn đề ngầm hiểu của độc giả..."
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-idea-angle">Góc khai thác mới</Label>
                  <Textarea
                    id="manual-idea-angle"
                    value={manualAngle}
                    onChange={(e) => setManualAngle(e.target.value)}
                    placeholder="Cách kể chuyện/phản biện khác với số đông..."
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-idea-audience">Đối tượng độc giả</Label>
                  <Input
                    id="manual-idea-audience"
                    value={manualAudience}
                    onChange={(e) => setManualAudience(e.target.value)}
                    placeholder={workspaceHint.targetAudience || "VD: Gen Z, Creator"}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-idea-goal">Mục tiêu bài viết</Label>
                  <Input
                    id="manual-idea-goal"
                    value={manualGoal}
                    onChange={(e) => setManualGoal(e.target.value)}
                    placeholder="VD: Kéo bình luận đồng cảm"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-idea-format">Định dạng</Label>
                  <Select
                    id="manual-idea-format"
                    value={manualFormat}
                    onChange={(e) =>
                      setManualFormat(
                        e.target.value as ContentIdeaDTO["format"]
                      )
                    }
                  >
                    <option value="short_post">Bài ngắn</option>
                    <option value="long_post">Bài dài</option>
                    <option value="thread_chain">Chuỗi Thread</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-idea-date">Ngày dự kiến (tùy chọn)</Label>
                  <Input
                    id="manual-idea-date"
                    type="date"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowManualForm(false)}
                >
                  Hủy
                </Button>
                <Button
                  id="save-manual-idea-btn"
                  type="submit"
                  disabled={savingManual}
                >
                  {savingManual && <Loader2 className="h-4 w-4 animate-spin" />}
                  Lưu ý tưởng
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <Input
            id="idea-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tiêu đề, hook, insight..."
            className="pl-9"
          />
        </div>
        <Select
          id="idea-filter-category"
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="sm:w-48"
        >
          <option value="all">Tất cả 7 nhóm</option>
          {(Object.keys(CATEGORY_META) as ContentIdeaDTO["category"][]).map(
            (cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_META[cat].label}
              </option>
            )
          )}
        </Select>
        <Select
          id="idea-filter-status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="sm:w-40"
        >
          <option value="all">Mọi trạng thái</option>
          {(Object.keys(STATUS_LABELS) as ContentIdeaDTO["status"][]).map(
            (st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            )
          )}
        </Select>
      </div>

      {/* Idea List */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-xl border border-stone-200 bg-white"
            />
          ))}
        </div>
      ) : ideas.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center">
            <p className="text-sm font-medium text-zinc-900">
              Chưa có ý tưởng nào trong kho
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-zinc-500">
              Bấm <strong>Sinh ý tưởng bằng AI</strong> (sau khi cấu hình AI Key)
              hoặc <strong>Tạo ý tưởng thủ công</strong> để bắt đầu xây dựng kho
              nội dung Threads.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {ideas.map((idea) => (
            <Card key={idea.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="default">
                      {CATEGORY_META[idea.category]?.short ?? idea.category}
                    </Badge>
                    <Badge variant="outline">
                      {FORMAT_LABELS[idea.format]}
                    </Badge>
                    <Badge variant="secondary">
                      {STATUS_LABELS[idea.status]}
                    </Badge>
                  </div>
                  <div className="rounded-md bg-zinc-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                    {idea.scoreOverall}/100
                  </div>
                </div>
                <CardTitle className="pt-2 text-base leading-snug">
                  {idea.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="rounded-lg border border-stone-200 bg-stone-50/80 p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    Hook đề xuất
                  </div>
                  <p className="mt-1 text-sm font-medium text-zinc-900">
                    &ldquo;{idea.suggestedHook}&rdquo;
                  </p>
                </div>

                <div className="space-y-1.5 text-xs leading-relaxed text-zinc-600">
                  <p>
                    <strong className="text-zinc-800">Insight:</strong>{" "}
                    {idea.insight}
                  </p>
                  <p>
                    <strong className="text-zinc-800">Góc khai thác:</strong>{" "}
                    {idea.angle}
                  </p>
                  <p>
                    <strong className="text-zinc-800">Độc giả:</strong>{" "}
                    {idea.targetAudience} ·{" "}
                    <strong className="text-zinc-800">Mục tiêu:</strong>{" "}
                    {idea.goal}
                  </p>
                </div>

                {/* 4-dimension scores */}
                <div className="grid grid-cols-4 gap-2 rounded-lg border border-stone-100 bg-stone-50/40 p-2 text-center">
                  {[
                    { label: "Mới lạ", value: idea.scoreNovelty },
                    { label: "Tương tác", value: idea.scoreEngagement },
                    { label: "Thương hiệu", value: idea.scoreBrandFit },
                    { label: "Chia sẻ", value: idea.scoreShareability },
                  ].map((s) => (
                    <div key={s.label}>
                      <div className="font-mono text-xs font-semibold text-zinc-900">
                        {s.value}
                      </div>
                      <div className="text-[10px] text-zinc-500">{s.label}</div>
                    </div>
                  ))}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-zinc-400" />
                    <input
                      type="date"
                      aria-label="Ngày lên lịch ý tưởng"
                      value={idea.scheduledDate ?? ""}
                      onChange={(e) =>
                        updateIdea(idea.id, {
                          scheduledDate: e.target.value || null,
                        })
                      }
                      className="h-7 rounded-md border border-stone-200 px-2 font-mono text-[11px] text-zinc-700"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      title="Lưu ý tưởng"
                      onClick={() => updateIdea(idea.id, { status: "saved" })}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      title="Lưu trữ"
                      onClick={() =>
                        updateIdea(idea.id, { status: "archived" })
                      }
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      title="Xóa ý tưởng"
                      onClick={() => deleteIdea(idea.id)}
                      className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                    <Link href={`/writer?ideaId=${idea.id}`}>
                      <Button size="sm">
                        <PenTool className="h-3.5 w-3.5" />
                        Viết bài
                      </Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
