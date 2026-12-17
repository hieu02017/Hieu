"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Sparkles,
  Plus,
  Trash2,
  Save,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  AtSign,
  AlertCircle,
  RefreshCw,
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
import { analyzePostQuality, THREADS_MAX_CHARS } from "@/lib/content/quality";
import {
  getPlatformMeta,
  PLATFORM_LIST,
  type ContentPlatform,
} from "@/lib/social/platforms";

interface BrandVoiceOption {
  id: string;
  name: string;
  isDefault: boolean;
}

interface IdeaOption {
  id: string;
  title: string;
  suggestedHook: string;
  insight: string;
  angle: string;
  category: string;
  format: string;
}

interface PillarOption {
  id: string;
  name: string;
}

interface PostSegmentDTO {
  id?: string;
  body: string;
  mediaType: "none" | "image" | "video";
  mediaUrl?: string | null;
}

interface PostDTO {
  id: string;
  title: string;
  platform?: ContentPlatform;
  contentFormat?: string;
  postType: "single" | "thread_chain";
  status: string;
  category: string | null;
  createdByAi: boolean;
  segments: Array<{
    id: string;
    orderIndex: number;
    body: string;
    charCount: number;
    mediaType: "none" | "image" | "video";
    mediaUrl: string | null;
  }>;
  qualityChecks: Record<string, unknown>;
  updatedAt: string;
}

const PROMPT_EXAMPLES = [
  "Viết 5 Threads về cung Xử Nữ, giọng văn Gen Z, có chiều sâu chiêm tinh, dễ viral.",
  "Viết một bài gây tranh luận về tình yêu, mở đầu bằng một câu hook mạnh, nội dung khoảng 150 từ.",
  "Viết chuỗi 4 phần chia sẻ bài học làm sản phẩm solo từ con số 0, thực tế, không màu mè.",
];

function WriterWorkspaceInner() {
  const { notify } = useToast();
  const searchParams = useSearchParams();
  const initialIdeaId = searchParams.get("ideaId") ?? "";

  const [voices, setVoices] = React.useState<BrandVoiceOption[]>([]);
  const [ideas, setIdeas] = React.useState<IdeaOption[]>([]);
  const [pillars, setPillars] = React.useState<PillarOption[]>([]);
  const [recentPosts, setRecentPosts] = React.useState<PostDTO[]>([]);
  const [aiConfigured, setAiConfigured] = React.useState<boolean | null>(null);

  // AI Prompt Studio state
  const [prompt, setPrompt] = React.useState("");
  const [selectedIdeaId, setSelectedIdeaId] = React.useState(initialIdeaId);
  const [selectedVoiceId, setSelectedVoiceId] = React.useState("");
  const [selectedPillarId, setSelectedPillarId] = React.useState("");
  const [format, setFormat] = React.useState<
    "auto" | "short_post" | "long_post" | "thread_chain"
  >("auto");
  const [variants, setVariants] = React.useState(1);
  const [optimizeHook, setOptimizeHook] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);

  // Composer / Editor state (works both for manual writing & editing AI drafts)
  const [editingPostId, setEditingPostId] = React.useState<string | null>(null);
  const [postPlatform, setPostPlatform] =
    React.useState<ContentPlatform>("threads");
  const [postContentFormat, setPostContentFormat] = React.useState("post");
  const [postTitle, setPostTitle] = React.useState("");
  const [postCategory, setPostCategory] = React.useState<string>("viral");
  const [segments, setSegments] = React.useState<PostSegmentDTO[]>([
    { body: "", mediaType: "none", mediaUrl: "" },
  ]);
  const [savingDraft, setSavingDraft] = React.useState(false);
  const [rewritePrompt, setRewritePrompt] = React.useState("");
  const [rewriting, setRewriting] = React.useState(false);

  const loadWorkspaceData = React.useCallback(async () => {
    const [voicesRes, ideasRes, postsRes, healthRes] = await Promise.all([
      fetch("/api/brand-voices", { cache: "no-store" }),
      fetch("/api/ideas", { cache: "no-store" }),
      fetch("/api/posts", { cache: "no-store" }),
      fetch("/api/health", { cache: "no-store" }),
    ]);
    const [voicesJson, ideasJson, postsJson, healthJson] = await Promise.all([
      voicesRes.json(),
      ideasRes.json(),
      postsRes.json(),
      healthRes.json(),
    ]);
    return { voicesJson, ideasJson, postsJson, healthJson };
  }, []);

  React.useEffect(() => {
    let active = true;
    loadWorkspaceData()
      .then(({ voicesJson, ideasJson, postsJson, healthJson }) => {
        if (!active) return;
        const vList: BrandVoiceOption[] = voicesJson.brandVoices ?? [];
        setVoices(vList);
        const def = vList.find((v) => v.isDefault);
        if (def) setSelectedVoiceId((prev) => prev || def.id);
        const iList: IdeaOption[] = ideasJson.ideas ?? [];
        setIdeas(iList);
        setPillars(ideasJson.pillars ?? []);
        setRecentPosts(postsJson.posts ?? []);
        setAiConfigured(Boolean(healthJson?.services?.aiProvider?.configured));

        if (initialIdeaId) {
          const matched = iList.find((i) => i.id === initialIdeaId);
          if (matched) {
            setPrompt(
              `Viết bài Threads từ ý tưởng: "${matched.title}".\nHook gợi ý: "${matched.suggestedHook}"\nGóc khai thác: ${matched.angle}`
            );
            setPostTitle(matched.title);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialIdeaId, loadWorkspaceData]);

  const reloadPosts = async () => {
    const res = await fetch("/api/posts", { cache: "no-store" });
    const data = await res.json();
    setRecentPosts(data.posts ?? []);
  };

  // Live deterministic Quality Gate on current composer segments
  const liveQuality = React.useMemo(() => {
    const nonEmpty = segments.map((s) => s.body);
    if (nonEmpty.every((s) => s.trim().length === 0)) return null;
    return analyzePostQuality(
      nonEmpty,
      recentPosts.map((p) => ({
        id: p.id,
        title: p.title,
        combinedBody: p.segments.map((s) => s.body).join("\n"),
      })),
      editingPostId ?? undefined
    );
  }, [segments, recentPosts, editingPostId]);

  const loadPostIntoEditor = (post: PostDTO) => {
    setEditingPostId(post.id);
    const plat: ContentPlatform = post.platform ?? "threads";
    setPostPlatform(plat);
    setPostContentFormat(post.contentFormat ?? getPlatformMeta(plat).defaultFormat);
    setPostTitle(post.title);
    setPostCategory(post.category ?? "viral");
    setSegments(
      post.segments.length > 0
        ? post.segments.map((s) => ({
            id: s.id,
            body: s.body,
            mediaType: s.mediaType,
            mediaUrl: s.mediaUrl ?? "",
          }))
        : [{ body: "", mediaType: "none", mediaUrl: "" }]
    );
  };

  const resetComposer = () => {
    setEditingPostId(null);
    setPostPlatform("threads");
    setPostContentFormat("post");
    setPostTitle("");
    setSegments([{ body: "", mediaType: "none", mediaUrl: "" }]);
  };

  const handleGenerateAI = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await fetch("/api/writer/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          ideaId: selectedIdeaId || null,
          brandVoiceId: selectedVoiceId || null,
          pillarId: selectedPillarId || null,
          format,
          variants,
          optimizeHook,
          saveDirectly: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể sinh nội dung bằng AI.");
      }
      const createdList: PostDTO[] = data.posts ?? [];
      if (createdList.length > 0) {
        loadPostIntoEditor(createdList[0]);
      }
      notify({
        type: "success",
        title: `Đã tạo ${createdList.length} bài viết`,
        description: `Tự động lưu ở trạng thái chờ duyệt (${data.providerUsed}).`,
      });
      await reloadPosts();
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể chạy AI Writer",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveComposer = async (targetStatus: "draft" | "pending_approval") => {
    const cleaned = segments
      .map((s) => ({
        body: s.body.trim(),
        mediaType: s.mediaType,
        mediaUrl: s.mediaUrl?.trim() || "",
      }))
      .filter((s) => s.body.length > 0);

    if (cleaned.length === 0) {
      notify({
        type: "error",
        title: "Nội dung đang trống",
        description: "Hãy nhập nội dung cho ít nhất 1 phần bài viết.",
      });
      return;
    }

    setSavingDraft(true);
    try {
      const url = editingPostId ? `/api/posts/${editingPostId}` : "/api/posts";
      const method = editingPostId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: postTitle.trim() || cleaned[0].body.split("\n")[0].slice(0, 80),
          platform: postPlatform,
          contentFormat: postContentFormat,
          ideaId: selectedIdeaId || null,
          brandVoiceId: selectedVoiceId || null,
          pillarId: selectedPillarId || null,
          category: postCategory || null,
          status: targetStatus,
          segments: cleaned,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu bài viết thất bại.");

      loadPostIntoEditor(data.post);
      notify({
        type: "success",
        title:
          targetStatus === "pending_approval"
            ? "Đã gửi bài vào hàng chờ kiểm duyệt"
            : "Đã lưu bản nháp vào PostgreSQL",
        description: data.post.title,
      });
      await reloadPosts();
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi lưu bài viết",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleRewriteWithAI = async () => {
    if (!editingPostId || !rewritePrompt.trim()) return;
    setRewriting(true);
    try {
      const res = await fetch("/api/writer/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postId: editingPostId,
          instruction: rewritePrompt,
          brandVoiceId: selectedVoiceId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Viết lại thất bại.");
      loadPostIntoEditor(data.post);
      setRewritePrompt("");
      notify({
        type: "success",
        title: "AI đã viết lại bài viết",
        description: "Đã cập nhật và chạy lại Quality Gate.",
      });
      await reloadPosts();
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể viết lại bằng AI",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setRewriting(false);
    }
  };

  const updateSegment = (idx: number, patch: Partial<PostSegmentDTO>) => {
    setSegments((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const addSegment = () => {
    if (segments.length >= 15) return;
    setSegments((prev) => [
      ...prev,
      { body: "", mediaType: "none", mediaUrl: "" },
    ]);
  };

  const removeSegment = (idx: number) => {
    if (segments.length <= 1) return;
    setSegments((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            AI Content Writer &amp; Thread Composer
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Viết bài ngắn, bài dài và chuỗi Threads nhiều phần bằng ngôn ngữ tự nhiên, áp dụng Brand Voice và kiểm tra chất lượng tự động.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={resetComposer}>
            <Plus className="h-3.5 w-3.5" />
            Bài mới
          </Button>
          <Link href="/publishing">
            <Button size="sm" variant="secondary">
              Mở Publishing Center
            </Button>
          </Link>
        </div>
      </div>

      {aiConfigured === false && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Chưa cấu hình AI Provider Key:</strong> Để dùng nút{" "}
              <em>Viết bài bằng AI</em>, hãy thêm API key tại Settings. Bạn vẫn
              có thể soạn bài đơn / chuỗi Thread nhiều phần ở khung{" "}
              <strong>Thread Composer</strong> bên dưới để test Quality Gate,
              duyệt bài và xếp lịch ngay!
            </span>
          </div>
          <Link href="/settings#ai-provider" className="shrink-0">
            <Button size="sm" variant="outline">
              Cấu hình AI Key
            </Button>
          </Link>
        </div>
      )}

      {/* AI Prompt Studio */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-zinc-600" />
            AI Prompt Studio (Ngôn ngữ tự nhiên)
          </CardTitle>
          <CardDescription>
            Mô tả tự nhiên yêu cầu viết bài — AI sẽ tự phân tích số lượng, giọng điệu, độ dài và tối ưu câu mở đầu.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerateAI} className="space-y-4">
            <div className="space-y-2">
              <Textarea
                id="writer-prompt-input"
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder='VD: "Viết 5 Threads về cung Xử Nữ, giọng văn Gen Z, có chiều sâu chiêm tinh, dễ viral."'
                required
              />
              <div className="flex flex-wrap gap-1.5">
                {PROMPT_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setPrompt(ex)}
                    className="rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-left text-[11px] text-zinc-600 transition-colors hover:bg-stone-100 hover:text-zinc-900 cursor-pointer"
                  >
                    {ex.slice(0, 62)}...
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1">
                <Label htmlFor="writer-brand-voice">Brand Voice</Label>
                <Select
                  id="writer-brand-voice"
                  value={selectedVoiceId}
                  onChange={(e) => setSelectedVoiceId(e.target.value)}
                >
                  <option value="">Mặc định tự nhiên</option>
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.isDefault ? "(Default)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="writer-idea-select">Ý tưởng nguồn (tùy chọn)</Label>
                <Select
                  id="writer-idea-select"
                  value={selectedIdeaId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedIdeaId(id);
                    const matched = ideas.find((i) => i.id === id);
                    if (matched) {
                      setPrompt(
                        `Viết bài Threads từ ý tưởng: "${matched.title}".\nHook gợi ý: "${matched.suggestedHook}"\nGóc khai thác: ${matched.angle}`
                      );
                      setPostTitle(matched.title);
                    }
                  }}
                >
                  <option value="">Không gắn ý tưởng</option>
                  {ideas.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="writer-format">Định dạng bài</Label>
                <Select
                  id="writer-format"
                  value={format}
                  onChange={(e) =>
                    setFormat(
                      e.target.value as
                        | "auto"
                        | "short_post"
                        | "long_post"
                        | "thread_chain"
                    )
                  }
                >
                  <option value="auto">Tự phân tích theo prompt</option>
                  <option value="short_post">Bài ngắn (1 phần)</option>
                  <option value="long_post">Bài dài có chiều sâu</option>
                  <option value="thread_chain">Chuỗi Thread nhiều phần</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="writer-variants">Số phiên bản</Label>
                <Select
                  id="writer-variants"
                  value={String(variants)}
                  onChange={(e) => setVariants(Number(e.target.value))}
                >
                  <option value="1">1 phiên bản</option>
                  <option value="2">2 phong cách</option>
                  <option value="3">3 phong cách</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="writer-pillar">Content Pillar</Label>
                <Select
                  id="writer-pillar"
                  value={selectedPillarId}
                  onChange={(e) => setSelectedPillarId(e.target.value)}
                >
                  <option value="">Chưa gắn Pillar</option>
                  {pillars.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-stone-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-600">
                <input
                  type="checkbox"
                  checked={optimizeHook}
                  onChange={(e) => setOptimizeHook(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-zinc-900"
                />
                Tự động tối ưu Hook mở đầu (&lt;120 ký tự) &amp; chống văn mẫu AI
              </label>
              <Button id="writer-generate-btn" type="submit" disabled={generating}>
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {generating ? "Đang sáng tác..." : "Viết bài bằng AI"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Main Split: Composer + Live Threads Preview & Quality Gate */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Composer */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>
                {editingPostId
                  ? "Biên tập bản thảo"
                  : "Soạn bài đa kênh (Threads / Facebook / Instagram / TikTok)"}
              </CardTitle>
              <CardDescription>
                Chọn nền tảng đăng bài, định dạng (Post / Ảnh / Reels / Video), gắn link media và gửi duyệt hoặc lên lịch.
              </CardDescription>
            </div>
            <Badge variant="outline" className="font-mono">
              {getPlatformMeta(postPlatform).shortLabel} · {segments.length} phần
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Platform Selector Pills + Format */}
            <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>Kênh đăng bài</Label>
                <span className="text-[11px] text-zinc-500">
                  Giới hạn gợi ý: {getPlatformMeta(postPlatform).maxChars} ký tự
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PLATFORM_LIST.map((p) => {
                  const active = postPlatform === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPostPlatform(p.id);
                        setPostContentFormat(p.defaultFormat);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? p.badgeClass
                          : "border border-stone-200 bg-white text-zinc-700 hover:bg-stone-100"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${active ? "bg-white" : p.dotClass}`}
                      />
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="composer-format">Định dạng bài đăng</Label>
                  <Select
                    id="composer-format"
                    value={postContentFormat}
                    onChange={(e) => setPostContentFormat(e.target.value)}
                    className="bg-white"
                  >
                    {getPlatformMeta(postPlatform).formats.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex items-end text-[11px] leading-relaxed text-zinc-500">
                  {postPlatform === "instagram" || postPlatform === "tiktok"
                    ? "Mẹo: IG & TikTok API yêu cầu link Ảnh/Video công khai. Nếu đăng từ máy, cứ soạn caption, lên lịch rồi đánh dấu Đã đăng trong Publishing Center."
                    : postPlatform === "facebook"
                      ? "Hỗ trợ đăng Status chữ, Ảnh hoặc Video lên Facebook Page qua Meta Graph API hoặc copy đăng tay."
                      : `Threads hỗ trợ bài đơn & chuỗi nhiều phần (tối đa ${THREADS_MAX_CHARS} ký tự/phần).`}
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="composer-title">Tiêu đề quản trị</Label>
                <Input
                  id="composer-title"
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder="Tiêu đề ngắn giúp dễ tìm trên lịch & kho bài"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="composer-category">Nhóm nội dung</Label>
                <Select
                  id="composer-category"
                  value={postCategory}
                  onChange={(e) => setPostCategory(e.target.value)}
                >
                  <option value="viral">Viral</option>
                  <option value="educational">Educational</option>
                  <option value="personal_branding">Personal Branding</option>
                  <option value="engagement">Engagement</option>
                  <option value="storytelling">Storytelling</option>
                  <option value="controversial">Controversial</option>
                  <option value="trend">Trend</option>
                </Select>
              </div>
            </div>

            <div className="space-y-3">
              {segments.map((seg, idx) => {
                const maxLen = getPlatformMeta(postPlatform).maxChars;
                const len = seg.body.length;
                const over = len > maxLen;
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-stone-200 bg-stone-50/50 p-3.5"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-700">
                        {postPlatform === "threads"
                          ? `Phần ${idx + 1}${idx === 0 ? " (Hook & mở bài)" : ""}`
                          : idx === 0
                            ? `Nội dung / Caption (${getPlatformMeta(postPlatform).shortLabel})`
                            : `Phần bổ sung ${idx + 1}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono text-xs ${
                            over ? "font-semibold text-red-600" : "text-zinc-500"
                          }`}
                        >
                          {len}/{maxLen}
                        </span>
                        {segments.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSegment(idx)}
                            className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Xóa phần ${idx + 1}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <Textarea
                      id={`composer-segment-${idx}`}
                      rows={4}
                      value={seg.body}
                      onChange={(e) =>
                        updateSegment(idx, { body: e.target.value })
                      }
                      placeholder={
                        idx === 0
                          ? "Viết câu hook mở đầu & nội dung bài đăng..."
                          : "Viết tiếp mạch ý cho phần tiếp theo..."
                      }
                      className="bg-white"
                    />
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <Select
                        value={seg.mediaType}
                        onChange={(e) =>
                          updateSegment(idx, {
                            mediaType: e.target.value as
                              | "none"
                              | "image"
                              | "video",
                          })
                        }
                      >
                        <option value="none">Chỉ văn bản</option>
                        <option value="image">Đính kèm URL Hình ảnh</option>
                        <option value="video">Đính kèm URL Video / Reels</option>
                      </Select>
                      {seg.mediaType !== "none" && (
                        <Input
                          className="sm:col-span-2 bg-white"
                          type="url"
                          value={seg.mediaUrl ?? ""}
                          onChange={(e) =>
                            updateSegment(idx, { mediaUrl: e.target.value })
                          }
                          placeholder="https://... (link ảnh/video công khai hoặc Drive/Canva)"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                id="add-thread-segment-btn"
                type="button"
                variant="outline"
                size="sm"
                onClick={addSegment}
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm phần vào chuỗi Thread
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  id="save-draft-btn"
                  type="button"
                  variant="outline"
                  onClick={() => handleSaveComposer("draft")}
                  disabled={savingDraft}
                >
                  <Save className="h-4 w-4" />
                  Lưu Draft
                </Button>
                <Button
                  id="send-approval-btn"
                  type="button"
                  onClick={() => handleSaveComposer("pending_approval")}
                  disabled={savingDraft}
                >
                  {savingDraft ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Gửi kiểm duyệt
                </Button>
              </div>
            </div>

            {editingPostId && (
              <div className="flex flex-col gap-2 rounded-lg border border-stone-200 bg-stone-50/70 p-3 sm:flex-row">
                <Input
                  value={rewritePrompt}
                  onChange={(e) => setRewritePrompt(e.target.value)}
                  placeholder="Yêu cầu AI viết lại (VD: Làm hook sắc hơn, rút gọn 20%, tăng tính tranh luận...)"
                  className="bg-white"
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleRewriteWithAI}
                  disabled={rewriting || !rewritePrompt.trim()}
                >
                  {rewriting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  AI viết lại
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Quality Gate + Threads Mobile Preview + Recent Drafts */}
        <div className="space-y-6 lg:col-span-5">
          {/* Live Quality Gate */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle>Kiểm tra chất lượng tự động</CardTitle>
                {liveQuality && (
                  <Badge variant={liveQuality.passed ? "success" : "warning"}>
                    {liveQuality.passed ? "Đạt chuẩn" : "Cần rà soát"}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {!liveQuality ? (
                <p className="text-xs text-zinc-500">
                  Nhập nội dung vào Composer để tự động kiểm tra độ dài 500 ký
                  tự, Hook, từ ngữ AI khuôn mẫu và tỷ lệ trùng lặp với các bài cũ.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-stone-200/80 bg-stone-50/60 p-2.5 text-center">
                    <div>
                      <div className="font-mono text-sm font-semibold text-zinc-900">
                        {liveQuality.totalWords}
                      </div>
                      <div className="text-[11px] text-zinc-500">Từ</div>
                    </div>
                    <div>
                      <div className="font-mono text-sm font-semibold text-zinc-900">
                        {liveQuality.maxSegmentChars}/500
                      </div>
                      <div className="text-[11px] text-zinc-500">Max/phần</div>
                    </div>
                    <div>
                      <div
                        className={`font-mono text-sm font-semibold ${
                          liveQuality.duplicateCheck.warning
                            ? "text-amber-700"
                            : "text-zinc-900"
                        }`}
                      >
                        {liveQuality.duplicateCheck.maxSimilarityPct}%
                      </div>
                      <div className="text-[11px] text-zinc-500">Trùng lặp</div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-stone-200/80 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-zinc-800">
                        Đánh giá Hook
                      </span>
                      <Badge
                        variant={
                          liveQuality.hookSummary.rating === "strong"
                            ? "success"
                            : liveQuality.hookSummary.rating === "ok"
                              ? "secondary"
                              : "warning"
                        }
                      >
                        {liveQuality.hookSummary.rating.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="mt-1 text-zinc-600">
                      {liveQuality.hookSummary.tip}
                    </p>
                  </div>

                  {liveQuality.warnings.length > 0 ? (
                    <ul className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                      {liveQuality.warnings.map((w) => (
                        <li key={w} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex items-center gap-1.5 text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Không phát hiện lỗi độ dài, văn mẫu hay trùng lặp.</span>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Threads Preview */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Xem trước hiển thị Threads</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {segments.map((seg, idx) => (
                <div key={idx} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white">
                      <AtSign className="h-4 w-4" />
                    </div>
                    {idx < segments.length - 1 && (
                      <div className="my-1 w-0.5 flex-1 bg-stone-200" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 pb-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-900">
                        threads_studio
                      </span>
                      <span className="font-mono text-[11px] text-zinc-400">
                        {idx + 1}/{segments.length}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-800">
                      {seg.body.trim() || (
                        <span className="italic text-zinc-400">
                          Nội dung phần {idx + 1} sẽ hiển thị tại đây...
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Recent Drafts from DB */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Bản thảo gần đây ({recentPosts.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {recentPosts.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Chưa có bài viết nào trong PostgreSQL.
                </p>
              ) : (
                recentPosts.slice(0, 6).map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => loadPostIntoEditor(post)}
                    className={`w-full rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                      editingPostId === post.id
                        ? "border-zinc-900 bg-zinc-900/[0.03]"
                        : "border-stone-200 hover:bg-stone-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-zinc-900">
                        {post.title}
                      </span>
                      <Badge variant="secondary" className="text-[10px]">
                        {post.status}
                      </Badge>
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500">
                      {post.segments.length} phần ·{" "}
                      {post.createdByAi ? "AI" : "Thủ công"}
                    </div>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function WriterPage() {
  return (
    <React.Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-xl border border-stone-200 bg-white" />
      }
    >
      <WriterWorkspaceInner />
    </React.Suspense>
  );
}
