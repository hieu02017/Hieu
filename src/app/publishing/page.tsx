"use client";

import * as React from "react";
import Link from "next/link";
import {
  Send,
  CheckCircle2,
  XCircle,
  CalendarClock,
  Trash2,
  AtSign,
  ExternalLink,
  RefreshCw,
  Loader2,
  Play,
  AlertTriangle,
  PenTool,
  CalendarX2,
  Copy,
  Check,
  CheckCheck,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";
import { formatRelativeTime } from "@/lib/utils";
import {
  getPlatformMeta,
  PLATFORM_LIST,
  type ContentPlatform,
} from "@/lib/social/platforms";

interface PostSegmentDTO {
  id: string;
  orderIndex: number;
  body: string;
  charCount: number;
  mediaType: "none" | "image" | "video";
  mediaUrl: string | null;
}

interface PostDTO {
  id: string;
  title: string;
  platform?: ContentPlatform;
  contentFormat?: string;
  postType: "single" | "thread_chain";
  category: string | null;
  status:
    | "draft"
    | "pending_approval"
    | "approved"
    | "rejected"
    | "scheduled"
    | "publishing"
    | "published"
    | "failed";
  rejectionNote: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  threadsAccountId: string | null;
  socialAccountId?: string | null;
  threadsPostId: string | null;
  threadsPermalink: string | null;
  externalPostId?: string | null;
  externalPermalink?: string | null;
  failureReason: string | null;
  createdByAi: boolean;
  segments: PostSegmentDTO[];
  updatedAt: string;
}

interface ThreadsAccountDTO {
  id: string;
  username: string;
  displayName: string | null;
  status: string;
}

interface SocialAccountDTO {
  id: string;
  platform: "facebook" | "instagram" | "tiktok";
  accountName: string;
  externalAccountId: string;
  tokenHint: string;
  status: string;
}

interface SchedulerState {
  autoPublishEnabled: boolean;
  dailyLimit: number;
  window: string;
  timezone: string;
  jobs: Array<{
    id: string;
    postId: string;
    runAt: string;
    status: string;
    attempts: number;
    lastError: string | null;
  }>;
}

const STATUS_TABS = [
  { key: "all", label: "Tất cả" },
  { key: "pending_approval", label: "Pending Approval" },
  { key: "draft", label: "Draft" },
  { key: "approved", label: "Approved" },
  { key: "scheduled", label: "Scheduled" },
  { key: "publishing", label: "Publishing" },
  { key: "published", label: "Published" },
  { key: "failed", label: "Failed" },
  { key: "rejected", label: "Rejected" },
] as const;

export default function PublishingCenterPage() {
  const { notify } = useToast();

  const [posts, setPosts] = React.useState<PostDTO[]>([]);
  const [accounts, setAccounts] = React.useState<ThreadsAccountDTO[]>([]);
  const [socialAccounts, setSocialAccounts] = React.useState<
    SocialAccountDTO[]
  >([]);
  const [scheduler, setScheduler] = React.useState<SchedulerState | null>(null);
  const [permissions, setPermissions] = React.useState({
    isAdmin: true,
    canPublish: true,
  });
  const [platformFilter, setPlatformFilter] = React.useState<
    "all" | ContentPlatform
  >("all");
  const [activeTab, setActiveTab] = React.useState<string>("all");
  const [selectedPostId, setSelectedPostId] = React.useState<string | null>(
    null
  );
  const [loading, setLoading] = React.useState(true);

  // Action states
  const [rejectReason, setRejectReason] = React.useState("");
  const [showRejectBox, setShowRejectBox] = React.useState(false);
  const [showMarkPublishedBox, setShowMarkPublishedBox] = React.useState(false);
  const [manualPermalink, setManualPermalink] = React.useState("");
  const [copiedPostId, setCopiedPostId] = React.useState<string | null>(null);
  const [scheduleDateTime, setScheduleDateTime] = React.useState("");
  const [selectedAccountId, setSelectedAccountId] = React.useState("");
  const [selectedSocialAccountId, setSelectedSocialAccountId] =
    React.useState("");
  const [rewriteInstruction, setRewriteInstruction] = React.useState("");
  const [busyAction, setBusyAction] = React.useState<string | null>(null);

  // Inline segment edit
  const [editingBody, setEditingBody] = React.useState(false);
  const [draftSegments, setDraftSegments] = React.useState<string[]>([]);

  const fetchAll = React.useCallback(async () => {
    const [postsRes, accRes, socialRes, schedRes, meRes] = await Promise.all([
      fetch("/api/posts", { cache: "no-store" }),
      fetch("/api/threads/accounts", { cache: "no-store" }),
      fetch("/api/social/accounts", { cache: "no-store" }),
      fetch("/api/scheduler/run", { cache: "no-store" }),
      fetch("/api/auth/me", { cache: "no-store" }),
    ]);
    const [postsJson, accJson, socialJson, schedJson, meJson] =
      await Promise.all([
        postsRes.json(),
        accRes.json(),
        socialRes.json(),
        schedRes.json(),
        meRes.json(),
      ]);
    return {
      posts: (postsJson.posts ?? []) as PostDTO[],
      accounts: (accJson.accounts ?? []) as ThreadsAccountDTO[],
      socialAccounts: (socialJson.accounts ?? []) as SocialAccountDTO[],
      scheduler: schedJson as SchedulerState,
      isAdmin: Boolean(meJson?.isAdmin),
      canPublish: Boolean(meJson?.canPublish),
    };
  }, []);

  React.useEffect(() => {
    let active = true;
    fetchAll()
      .then((res) => {
        if (!active) return;
        setPosts(res.posts);
        setAccounts(res.accounts);
        setSocialAccounts(res.socialAccounts);
        setScheduler(res.scheduler);
        setPermissions({ isAdmin: res.isAdmin, canPublish: res.canPublish });
        if (res.accounts.length > 0) {
          setSelectedAccountId((prev) => prev || res.accounts[0].id);
        }
        if (res.posts.length > 0) {
          setSelectedPostId((prev) => prev || res.posts[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAll]);

  const reload = async (keepId?: string | null) => {
    const res = await fetchAll();
    setPosts(res.posts);
    setAccounts(res.accounts);
    setSocialAccounts(res.socialAccounts);
    setScheduler(res.scheduler);
    if (keepId) {
      setSelectedPostId(keepId);
    } else if (
      selectedPostId &&
      !res.posts.some((p) => p.id === selectedPostId)
    ) {
      setSelectedPostId(res.posts[0]?.id ?? null);
    }
  };

  const platformFilteredPosts = React.useMemo(() => {
    if (platformFilter === "all") return posts;
    return posts.filter((p) => (p.platform ?? "threads") === platformFilter);
  }, [posts, platformFilter]);

  const filteredPosts = React.useMemo(() => {
    if (activeTab === "all") return platformFilteredPosts;
    return platformFilteredPosts.filter((p) => p.status === activeTab);
  }, [platformFilteredPosts, activeTab]);

  const selectedPost =
    posts.find((p) => p.id === selectedPostId) ?? filteredPosts[0] ?? null;

  const counts = React.useMemo(() => {
    const map: Record<string, number> = { all: platformFilteredPosts.length };
    for (const p of platformFilteredPosts) {
      map[p.status] = (map[p.status] ?? 0) + 1;
    }
    return map;
  }, [platformFilteredPosts]);

  const handleApprove = async (postId: string) => {
    setBusyAction("approve");
    try {
      const res = await fetch(`/api/posts/${postId}/approve`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Duyệt bài thất bại.");
      notify({
        type: "success",
        title: "Đã phê duyệt bài viết",
        description: "Bài sẵn sàng để lên lịch hoặc xuất bản qua Threads API.",
      });
      await reload(postId);
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể duyệt bài",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleReject = async (postId: string) => {
    if (!rejectReason.trim()) return;
    setBusyAction("reject");
    try {
      const res = await fetch(`/api/posts/${postId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Từ chối thất bại.");
      setRejectReason("");
      setShowRejectBox(false);
      notify({ type: "info", title: "Đã từ chối bài viết" });
      await reload(postId);
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi từ chối bài",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSchedule = async (post: PostDTO) => {
    if (!scheduleDateTime) {
      notify({
        type: "error",
        title: "Chọn ngày giờ đăng",
        description: "Vui lòng chọn thời điểm muốn lên lịch xuất bản.",
      });
      return;
    }
    setBusyAction("schedule");
    try {
      const iso = new Date(scheduleDateTime).toISOString();
      const plat = post.platform ?? "threads";
      const res = await fetch(`/api/posts/${post.id}/schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduledAt: iso,
          threadsAccountId: plat === "threads" ? selectedAccountId || null : null,
          socialAccountId:
            plat !== "threads" ? selectedSocialAccountId || null : null,
          approveNow: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lên lịch thất bại.");
      notify({
        type: "success",
        title: `Đã lên lịch ${getPlatformMeta(plat).shortLabel}`,
        description:
          data.autoPublishWarning ||
          `Đã đưa vào lịch lúc ${new Date(iso).toLocaleString("vi-VN")}.`,
      });
      setScheduleDateTime("");
      await reload(post.id);
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể lên lịch",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnschedule = async (postId: string) => {
    setBusyAction("unschedule");
    try {
      const res = await fetch(`/api/posts/${postId}/schedule`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Hủy lịch thất bại.");
      notify({
        type: "info",
        title: "Đã hủy lịch đăng",
        description: "Bài đã được chuyển về trạng thái Approved.",
      });
      await reload(postId);
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi hủy lịch",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishNow = async (post: PostDTO) => {
    setBusyAction("publish");
    try {
      const plat = post.platform ?? "threads";
      const res = await fetch(`/api/posts/${post.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadsAccountId: plat === "threads" ? selectedAccountId || null : null,
          socialAccountId:
            plat !== "threads" ? selectedSocialAccountId || null : null,
        }),
      });
      const rawText = await res.text();
      let data: {
        error?: string;
        post?: { threadsPermalink?: string; externalPermalink?: string };
      } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {
          error:
            res.status === 504
              ? "Máy chủ quá thời gian chờ phản hồi từ nền tảng (HTTP 504). Hãy kiểm tra kênh đăng trước khi bấm thử lại."
              : `Phản hồi không hợp lệ từ máy chủ (HTTP ${res.status}).`,
        };
      }
      if (!res.ok) throw new Error(data.error || "Đăng bài thất bại.");
      notify({
        type: "success",
        title: `Đã xuất bản lên ${getPlatformMeta(plat).label}!`,
        description:
          data.post?.externalPermalink ||
          data.post?.threadsPermalink ||
          "Đã lưu ID bài đăng trong PostgreSQL.",
      });
      await reload(post.id);
    } catch (err) {
      notify({
        type: "error",
        title: "Xuất bản thất bại",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
      await reload(post.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkPublished = async (postId: string) => {
    setBusyAction("mark_published");
    try {
      const res = await fetch(`/api/posts/${postId}/mark-published`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permalink: manualPermalink.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể đánh dấu đã đăng.");
      setManualPermalink("");
      setShowMarkPublishedBox(false);
      notify({
        type: "success",
        title: "Đã đánh dấu bài viết Đã đăng!",
        description: data.post?.externalPermalink || "Đã cập nhật trạng thái Published.",
      });
      await reload(postId);
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi đánh dấu đã đăng",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyPostContent = async (post: PostDTO) => {
    const text = post.segments.map((s) => s.body).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPostId(post.id);
      setTimeout(() => setCopiedPostId(null), 2000);
      notify({
        type: "info",
        title: "Đã copy nội dung bài viết",
        description: "Bạn có thể dán lên Facebook / Instagram / TikTok để đăng tay.",
      });
    } catch {
      notify({ type: "error", title: "Trình duyệt không hỗ trợ copy tự động." });
    }
  };

  const handleRewrite = async (postId: string) => {
    if (!rewriteInstruction.trim()) return;
    setBusyAction("rewrite");
    try {
      const res = await fetch("/api/writer/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postId,
          instruction: rewriteInstruction,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI viết lại thất bại.");
      setRewriteInstruction("");
      notify({ type: "success", title: "AI đã viết lại nội dung bài" });
      await reload(postId);
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể gọi AI viết lại",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveInlineEdit = async (postId: string) => {
    setBusyAction("edit");
    try {
      const res = await fetch(`/api/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments: draftSegments
            .map((b) => b.trim())
            .filter(Boolean)
            .map((body) => ({ body, mediaType: "none" })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu chỉnh sửa thất bại.");
      setEditingBody(false);
      notify({ type: "success", title: "Đã lưu nội dung chỉnh sửa" });
      await reload(postId);
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi lưu chỉnh sửa",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeletePost = async (postId: string) => {
    setBusyAction("delete");
    try {
      const res = await fetch(`/api/posts/${postId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa thất bại.");
      notify({ type: "info", title: "Đã xóa bài viết" });
      await reload(null);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunScheduler = async () => {
    setBusyAction("scheduler");
    try {
      const res = await fetch("/api/scheduler/run", { method: "POST" });
      const data = await res.json();
      notify({
        type: data.failed > 0 ? "error" : "info",
        title: `Scheduler đã kiểm tra ${data.dueJobs ?? 0} job đến hạn`,
        description: `Thành công: ${data.succeeded ?? 0} · Bỏ qua theo guardrail: ${data.skippedGuardrail ?? 0} · Lỗi: ${data.failed ?? 0}`,
      });
      await reload(selectedPostId);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectThreadsOAuth = async () => {
    try {
      const res = await fetch("/api/auth/threads/start");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Chưa cấu hình Meta App.");
      }
      window.location.href = data.authorizeUrl;
    } catch (err) {
      notify({
        type: "error",
        title: "Chưa thể mở Meta Threads OAuth",
        description: err instanceof Error ? err.message : "Kiểm tra Settings.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Publishing Center &amp; Approval Workbench
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Xem trước, chỉnh sửa, yêu cầu AI viết lại, phê duyệt, lên lịch và xuất bản chính thức qua Meta Threads API.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {permissions.canPublish && (
            <Button
              id="run-scheduler-btn"
              variant="outline"
              size="sm"
              onClick={handleRunScheduler}
              disabled={busyAction === "scheduler"}
            >
              {busyAction === "scheduler" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Chạy Scheduler ngay
            </Button>
          )}
          {permissions.isAdmin && (
            <Button
              id="connect-threads-oauth-btn"
              size="sm"
              onClick={handleConnectThreadsOAuth}
            >
              <AtSign className="h-3.5 w-3.5" />
              Kết nối Threads (OAuth 2.0)
            </Button>
          )}
        </div>
      </div>

      {!permissions.canPublish && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <strong>Quyền Nhân viên biên tập:</strong> Bạn có thể xem trước, chỉnh sửa bài nháp và yêu cầu AI viết lại. Các thao tác <strong>Duyệt bài, Lên lịch &amp; Đăng lên Threads</strong> sẽ do Admin thực hiện (hoặc Admin cấp thêm quyền đăng trong Settings).
        </div>
      )}

      {/* Connected Account & Scheduler Status Bar */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center justify-between p-4 text-xs">
            <div>
              <div className="font-medium text-zinc-500">
                Tài khoản Meta Threads (OAuth chính thức)
              </div>
              <div className="mt-1 text-sm font-semibold text-zinc-900">
                {accounts.length > 0
                  ? accounts.map((a) => `@${a.username}`).join(", ")
                  : "Chưa kết nối tài khoản nào"}
              </div>
            </div>
            <Link href="/settings#meta-threads">
              <Button variant="outline" size="sm">
                Cài đặt Meta App
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4 text-xs">
            <div>
              <div className="font-medium text-zinc-500">
                Background Scheduler &amp; Guardrails
              </div>
              <div className="mt-1 text-sm font-semibold text-zinc-900">
                Auto-Publish:{" "}
                {scheduler?.autoPublishEnabled ? "BẬT" : "TẮT (Duyệt thủ công)"} ·{" "}
                {scheduler?.dailyLimit ?? 3} bài/ngày ({scheduler?.window ?? "08:00–22:00"})
              </div>
            </div>
            <Badge
              variant={scheduler?.autoPublishEnabled ? "warning" : "secondary"}
            >
              {scheduler?.jobs.filter((j) => j.status === "queued").length ?? 0}{" "}
              queued
            </Badge>
          </CardContent>
        </Card>
      </div>

      {/* Platform Filter Tabs */}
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
          Tất cả kênh ({posts.length})
        </button>
        {PLATFORM_LIST.map((p) => {
          const active = platformFilter === p.id;
          const cnt = posts.filter((x) => (x.platform ?? "threads") === p.id).length;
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
              {p.shortLabel} ({cnt})
            </button>
          );
        })}
      </div>

      {/* Status Filter Tabs */}
      <div
        role="tablist"
        aria-label="Lọc bài viết theo trạng thái"
        className="flex flex-wrap gap-1.5"
      >
        {STATUS_TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-zinc-900 text-white"
                  : "border border-stone-200 bg-white text-zinc-600 hover:bg-stone-50"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded px-1.5 font-mono text-[11px] ${
                  active ? "bg-white/20 text-white" : "bg-stone-100 text-zinc-700"
                }`}
              >
                {counts[tab.key] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Split Workbench */}
      {loading ? (
        <div className="h-72 animate-pulse rounded-xl border border-stone-200 bg-white" />
      ) : filteredPosts.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center">
            <Send className="mx-auto h-7 w-7 text-zinc-400" />
            <p className="mt-2 text-sm font-medium text-zinc-900">
              Không có bài viết nào ở trạng thái / kênh này
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500">
              Tạo bài mới tại AI Writer cho Threads, Facebook, Instagram hoặc TikTok để duyệt và lên lịch đăng.
            </p>
            <Link href="/writer" className="mt-4 inline-block">
              <Button size="sm">
                <PenTool className="h-3.5 w-3.5" />
                Mở AI Writer
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left List */}
          <div className="space-y-2 lg:col-span-5">
            {filteredPosts.map((post) => {
              const isSelected = selectedPost?.id === post.id;
              const pMeta = getPlatformMeta(post.platform);
              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => {
                    setSelectedPostId(post.id);
                    setEditingBody(false);
                    setShowRejectBox(false);
                    setShowMarkPublishedBox(false);
                  }}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "border-zinc-900 bg-white shadow-xs"
                      : "border-stone-200 bg-white/80 hover:border-stone-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${pMeta.badgeClass}`}
                      >
                        {pMeta.shortLabel}
                      </span>
                      <Badge
                        variant={
                          post.status === "published"
                            ? "success"
                            : post.status === "failed" ||
                                post.status === "rejected"
                              ? "danger"
                              : post.status === "pending_approval" ||
                                  post.status === "scheduled"
                                ? "warning"
                                : "secondary"
                        }
                      >
                        {post.status}
                      </Badge>
                    </div>
                    <span className="text-[11px] text-zinc-400">
                      {formatRelativeTime(post.updatedAt)}
                    </span>
                  </div>
                  <div className="mt-2 line-clamp-1 text-sm font-semibold text-zinc-900">
                    {post.title}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-zinc-500">
                    {post.segments[0]?.body}
                  </p>
                  <div className="mt-2 flex items-center gap-2 font-mono text-[11px] text-zinc-400">
                    <span>
                      {post.contentFormat || "post"} · {post.segments.length} phần
                    </span>
                    {post.scheduledAt && (
                      <span>
                        · Lịch:{" "}
                        {new Date(post.scheduledAt).toLocaleString("vi-VN")}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Inspection & Action Workbench */}
          {selectedPost && (
            <Card className="lg:col-span-7">
              <CardHeader className="border-b border-stone-100 pb-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          getPlatformMeta(selectedPost.platform).badgeClass
                        }`}
                      >
                        {getPlatformMeta(selectedPost.platform).label}
                      </span>
                      <Badge variant="default">{selectedPost.status}</Badge>
                      <Badge variant="outline">
                        {selectedPost.contentFormat || selectedPost.postType}
                      </Badge>
                    </div>
                    <CardTitle className="mt-2">{selectedPost.title}</CardTitle>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyPostContent(selectedPost)}
                    >
                      {copiedPostId === selectedPost.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedPostId === selectedPost.id ? "Đã copy" : "Copy"}
                    </Button>
                    {selectedPost.status !== "published" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setDraftSegments(
                            selectedPost.segments.map((s) => s.body)
                          );
                          setEditingBody((v) => !v);
                        }}
                      >
                        {editingBody ? "Đóng sửa" : "Chỉnh sửa"}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeletePost(selectedPost.id)}
                      className="text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-4">
                {/* Status Alerts */}
                {selectedPost.failureReason && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <div>
                      <div className="font-semibold">
                        Lỗi xuất bản {getPlatformMeta(selectedPost.platform).label} API:
                      </div>
                      <p className="mt-0.5">{selectedPost.failureReason}</p>
                    </div>
                  </div>
                )}

                {selectedPost.rejectionNote && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <strong>Lý do từ chối:</strong> {selectedPost.rejectionNote}
                  </div>
                )}

                {(selectedPost.externalPermalink ||
                  selectedPost.threadsPermalink) && (
                  <a
                    href={
                      selectedPost.externalPermalink ||
                      selectedPost.threadsPermalink ||
                      "#"
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Xem bài đã đăng (
                    {selectedPost.externalPermalink ||
                      selectedPost.threadsPermalink}
                    )
                  </a>
                )}

                {/* Content Preview or Inline Editor */}
                {editingBody ? (
                  <div className="space-y-3">
                    {draftSegments.map((txt, idx) => (
                      <div key={idx} className="space-y-1">
                        <Label>
                          Phần {idx + 1} ({txt.length}/500)
                        </Label>
                        <Textarea
                          rows={4}
                          value={txt}
                          onChange={(e) =>
                            setDraftSegments((prev) =>
                              prev.map((item, i) =>
                                i === idx ? e.target.value : item
                              )
                            )
                          }
                        />
                      </div>
                    ))}
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingBody(false)}
                      >
                        Hủy
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleSaveInlineEdit(selectedPost.id)}
                        disabled={busyAction === "edit"}
                      >
                        Lưu chỉnh sửa
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/50 p-4">
                    {selectedPost.segments.map((seg, idx) => (
                      <div key={seg.id} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">
                            {idx + 1}
                          </div>
                          {idx < selectedPost.segments.length - 1 && (
                            <div className="my-1 w-0.5 flex-1 bg-stone-200" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 pb-2">
                          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-800">
                            {seg.body}
                          </p>
                          <div className="mt-1 font-mono text-[11px] text-zinc-400">
                            {seg.charCount}/500 ký tự
                            {seg.mediaType !== "none"
                              ? ` · Media: ${seg.mediaType}`
                              : ""}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Approval & Rewrite Controls */}
                {selectedPost.status !== "published" && (
                  <div className="space-y-4 border-t border-stone-100 pt-4">
                    {permissions.canPublish && (
                      <>
                        {selectedPost.status === "publishing" && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-900">
                            <strong>Bài đang ở trạng thái publishing:</strong> Nếu đứng quá 20 giây mà chưa xong (do mạng hoặc máy chủ ngắt giữa chừng), hãy kiểm tra trên Threads xem bài đã lên chưa — nếu chưa, bấm{" "}
                            <strong>Thử đăng lại ngay</strong> hoặc{" "}
                            <strong>Đưa về Đã duyệt</strong>.
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          {(selectedPost.status === "draft" ||
                            selectedPost.status === "pending_approval" ||
                            selectedPost.status === "rejected" ||
                            selectedPost.status === "publishing") && (
                            <Button
                              id="approve-post-btn"
                              size="sm"
                              variant={
                                selectedPost.status === "publishing"
                                  ? "outline"
                                  : "default"
                              }
                              onClick={() => handleApprove(selectedPost.id)}
                              disabled={busyAction === "approve"}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {selectedPost.status === "publishing"
                                ? "Đưa về Đã duyệt"
                                : "Duyệt bài (Approve)"}
                            </Button>
                          )}

                          {selectedPost.status !== "rejected" && (
                            <Button
                              id="toggle-reject-btn"
                              variant="outline"
                              size="sm"
                              onClick={() => setShowRejectBox((v) => !v)}
                            >
                              <XCircle className="h-3.5 w-3.5 text-red-600" />
                              Từ chối
                            </Button>
                          )}

                          {(selectedPost.status === "approved" ||
                            selectedPost.status === "scheduled" ||
                            selectedPost.status === "failed" ||
                            selectedPost.status === "publishing") && (
                            <Button
                              id="publish-now-btn"
                              size="sm"
                              variant="secondary"
                              onClick={() => handlePublishNow(selectedPost)}
                              disabled={busyAction === "publish"}
                            >
                              {busyAction === "publish" ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              {selectedPost.status === "publishing"
                                ? "Thử đăng lại ngay"
                                : `Đăng ngay qua ${getPlatformMeta(selectedPost.platform).shortLabel} API`}
                            </Button>
                          )}

                          <Button
                            id="toggle-mark-published-btn"
                            variant="outline"
                            size="sm"
                            onClick={() => setShowMarkPublishedBox((v) => !v)}
                          >
                            <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
                            Đánh dấu đã đăng
                          </Button>

                          {selectedPost.status === "scheduled" && (
                            <Button
                              id="unschedule-post-btn"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleUnschedule(selectedPost.id)}
                              disabled={busyAction === "unschedule"}
                            >
                              <CalendarX2 className="h-3.5 w-3.5" />
                              Hủy lịch
                            </Button>
                          )}
                        </div>

                        {showMarkPublishedBox && (
                          <div className="flex flex-col gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 sm:flex-row">
                            <Input
                              id="manual-permalink-input"
                              type="url"
                              value={manualPermalink}
                              onChange={(e) => setManualPermalink(e.target.value)}
                              placeholder="Dán link bài đã đăng (https://facebook.com/... / instagram.com/... / tiktok.com/... — tùy chọn)"
                              className="bg-white"
                            />
                            <Button
                              id="confirm-mark-published-btn"
                              size="sm"
                              onClick={() => handleMarkPublished(selectedPost.id)}
                              disabled={busyAction === "mark_published"}
                            >
                              {busyAction === "mark_published" ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCheck className="h-3.5 w-3.5" />
                              )}
                              Xác nhận Đã đăng
                            </Button>
                          </div>
                        )}

                        {showRejectBox && (
                          <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50/40 p-3 sm:flex-row">
                            <Input
                              id="reject-reason-input"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Nhập lý do từ chối / góp ý sửa bài..."
                              className="bg-white"
                            />
                            <Button
                              id="confirm-reject-btn"
                              variant="destructive"
                              size="sm"
                              onClick={() => handleReject(selectedPost.id)}
                              disabled={
                                busyAction === "reject" || !rejectReason.trim()
                              }
                            >
                              Xác nhận từ chối
                            </Button>
                          </div>
                        )}

                        {/* Schedule / Reschedule Bar */}
                        <div className="grid gap-2 rounded-xl border border-stone-200 bg-white p-3 sm:grid-cols-12">
                          <div className="space-y-1 sm:col-span-5">
                            <Label htmlFor="schedule-datetime-input">
                              Lên lịch / Đổi lịch đăng
                            </Label>
                            <Input
                              id="schedule-datetime-input"
                              type="datetime-local"
                              value={scheduleDateTime}
                              onChange={(e) =>
                                setScheduleDateTime(e.target.value)
                              }
                            />
                          </div>
                          <div className="space-y-1 sm:col-span-4">
                            {(selectedPost.platform ?? "threads") === "threads" ? (
                              <>
                                <Label htmlFor="schedule-account-select">
                                  Tài khoản Threads
                                </Label>
                                <Select
                                  id="schedule-account-select"
                                  value={selectedAccountId}
                                  onChange={(e) =>
                                    setSelectedAccountId(e.target.value)
                                  }
                                >
                                  <option value="">
                                    {accounts.length > 0
                                      ? "Mặc định tài khoản đầu tiên"
                                      : "Chưa kết nối OAuth"}
                                  </option>
                                  {accounts.map((acc) => (
                                    <option key={acc.id} value={acc.id}>
                                      @{acc.username}
                                    </option>
                                  ))}
                                </Select>
                              </>
                            ) : (
                              <>
                                <Label htmlFor="schedule-social-select">
                                  Tài khoản{" "}
                                  {getPlatformMeta(selectedPost.platform).shortLabel}
                                </Label>
                                <Select
                                  id="schedule-social-select"
                                  value={selectedSocialAccountId}
                                  onChange={(e) =>
                                    setSelectedSocialAccountId(e.target.value)
                                  }
                                >
                                  <option value="">
                                    {socialAccounts.some(
                                      (a) => a.platform === selectedPost.platform
                                    )
                                      ? "Mặc định kênh đầu tiên"
                                      : "Chế độ đăng tay (chưa gắn API)"}
                                  </option>
                                  {socialAccounts
                                    .filter(
                                      (a) => a.platform === selectedPost.platform
                                    )
                                    .map((acc) => (
                                      <option key={acc.id} value={acc.id}>
                                        {acc.accountName} (
                                        {acc.status === "connected"
                                          ? "API"
                                          : "Đăng tay"}
                                        )
                                      </option>
                                    ))}
                                </Select>
                              </>
                            )}
                          </div>
                          <div className="flex items-end sm:col-span-3">
                            <Button
                              id="schedule-post-btn"
                              type="button"
                              variant="outline"
                              className="w-full"
                              onClick={() => handleSchedule(selectedPost)}
                              disabled={busyAction === "schedule"}
                            >
                              <CalendarClock className="h-3.5 w-3.5" />
                              Lên lịch
                            </Button>
                          </div>
                        </div>
                      </>
                    )}

                    {/* AI Rewrite */}
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        value={rewriteInstruction}
                        onChange={(e) => setRewriteInstruction(e.target.value)}
                        placeholder="Yêu cầu AI viết lại bài này (VD: tăng cảm xúc, rút gọn câu hook)..."
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRewrite(selectedPost.id)}
                        disabled={
                          busyAction === "rewrite" || !rewriteInstruction.trim()
                        }
                      >
                        {busyAction === "rewrite" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        Yêu cầu AI viết lại
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
