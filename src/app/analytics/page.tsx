"use client";

import * as React from "react";
import {
  BarChart3,
  Eye,
  Heart,
  MessageCircle,
  Repeat2,
  Quote,
  RefreshCw,
  Sparkles,
  ExternalLink,
  Info,
  Loader2,
  Clock,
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
import { useToast } from "@/components/ui/toast";
import { formatRelativeTime } from "@/lib/utils";

interface AnalyticsResponse {
  summary: {
    totalPostsCreated: number;
    totalPublished: number;
    syncedSnapshotsCount: number;
    connectedAccountsCount: number;
    lastSyncedAt: string | null;
  };
  totals: {
    views: number | null;
    likes: number | null;
    replies: number | null;
    reposts: number | null;
    quotes: number | null;
  };
  byCategory: Array<{
    category: string;
    totalPosts: number;
    publishedCount: number;
    totalViews: number | null;
    totalInteractions: number | null;
    engagementRatePct: number | null;
  }>;
  byHour: Array<{
    hour: number;
    label: string;
    postCount: number;
    avgInteractions: number | null;
  }>;
  postPerformance: Array<{
    id: string;
    title: string;
    category: string | null;
    postType: string;
    publishedAt: string | null;
    threadsPermalink: string | null;
    metrics: {
      views: number | null;
      likes: number | null;
      replies: number | null;
      reposts: number | null;
      quotes: number | null;
      interactions: number | null;
      engagementRatePct: number | null;
      fetchedAt: string | null;
    };
  }>;
}

interface AIRecommendationPayload {
  executiveSummary?: string;
  topWinningPatterns?: string[];
  postingTimingAdvice?: string;
  nextContentExperiments?: Array<{ idea: string; why: string }>;
}

export default function AnalyticsPage() {
  const { notify } = useToast();
  const [data, setData] = React.useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [analyzing, setAnalyzing] = React.useState(false);
  const [recommendations, setRecommendations] =
    React.useState<AIRecommendationPayload | null>(null);

  const fetchAnalytics = React.useCallback(async () => {
    const res = await fetch("/api/analytics", { cache: "no-store" });
    return (await res.json()) as AnalyticsResponse;
  }, []);

  React.useEffect(() => {
    let active = true;
    fetchAnalytics()
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAnalytics]);

  const handleSyncInsights = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/analytics/sync", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Đồng bộ thất bại.");
      notify({
        type: "success",
        title: `Đã đồng bộ ${json.synced ?? 0} bài từ Threads Insights API`,
        description: json.message || undefined,
      });
      setData(await fetchAnalytics());
    } catch (err) {
      notify({
        type: "error",
        title: "Chưa thể đồng bộ Threads Insights",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleGenerateRecommendations = async () => {
    setAnalyzing(true);
    try {
      const res = await fetch("/api/analytics/recommendations", {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Phân tích AI thất bại.");
      setRecommendations(json.recommendations ?? null);
      notify({
        type: "success",
        title: "Đã hoàn tất phân tích tối ưu nội dung",
        description: `Phân tích ${json.analyzedPostsCount} bài thực tế (${json.providerUsed}).`,
      });
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể chạy AI Optimization Advisor",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const metricCards = [
    {
      label: "Lượt xem (Views)",
      value: data?.totals.views ?? null,
      field: "views",
      icon: Eye,
    },
    {
      label: "Lượt thích (Likes)",
      value: data?.totals.likes ?? null,
      field: "likes",
      icon: Heart,
    },
    {
      label: "Bình luận (Replies)",
      value: data?.totals.replies ?? null,
      field: "replies",
      icon: MessageCircle,
    },
    {
      label: "Chia sẻ lại (Reposts)",
      value: data?.totals.reposts ?? null,
      field: "reposts",
      icon: Repeat2,
    },
    {
      label: "Trích dẫn (Quotes)",
      value: data?.totals.quotes ?? null,
      field: "quotes",
      icon: Quote,
    },
  ];

  const maxCatPosts = Math.max(
    1,
    ...(data?.byCategory.map((c) => c.totalPosts) ?? [1])
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Threads Analytics &amp; Optimization
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Theo dõi hiệu suất bài đăng thực tế từ Meta Threads Insights API và tối ưu chiến lược nội dung bằng AI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            id="sync-insights-btn"
            variant="outline"
            size="sm"
            onClick={handleSyncInsights}
            disabled={syncing}
          >
            {syncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Đồng bộ Threads Insights
          </Button>
          <Button
            id="ai-optimize-analytics-btn"
            size="sm"
            onClick={handleGenerateRecommendations}
            disabled={analyzing}
          >
            {analyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            AI đề xuất tối ưu
          </Button>
        </div>
      </div>

      {/* Zero-fake-metrics honesty notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-stone-200 bg-white px-4 py-3 text-xs leading-relaxed text-zinc-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
        <span>
          <strong>Nguyên tắc trung thực dữ liệu:</strong> Chỉ số tương tác chỉ hiển thị khi được đồng bộ từ Meta Threads Insights API (quyền{" "}
          <code className="font-mono">threads_manage_insights</code>). Khi API chưa kết nối hoặc không trả về chỉ số, hệ thống hiển thị{" "}
          <code className="font-mono">N/A</code> và tuyệt đối không tạo số liệu giả.
          {data?.summary.lastSyncedAt && (
            <span className="ml-1 text-zinc-500">
              Đồng bộ gần nhất: {formatRelativeTime(data.summary.lastSyncedAt)}.
            </span>
          )}
        </span>
      </div>

      {/* Real DB Published Count + 5 API Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs font-medium text-zinc-500">
              Tổng bài đã đăng
            </div>
            <div className="mt-3 font-mono text-2xl font-semibold text-zinc-950">
              {loading ? "—" : data?.summary.totalPublished ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-zinc-400">
              Trong tổng {data?.summary.totalPostsCreated ?? 0} bài tạo
            </div>
          </CardContent>
        </Card>

        {metricCards.map((m) => {
          const Icon = m.icon;
          return (
            <Card key={m.field}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-500">
                    {m.label}
                  </span>
                  <Icon className="h-3.5 w-3.5 text-zinc-400" />
                </div>
                <div
                  className={`mt-3 font-mono text-2xl font-semibold ${
                    m.value === null ? "text-zinc-300" : "text-zinc-950"
                  }`}
                >
                  {loading
                    ? "—"
                    : m.value === null
                      ? "N/A"
                      : m.value.toLocaleString("vi-VN")}
                </div>
                <div className="mt-1 text-[11px] text-zinc-400">
                  {m.value === null ? `Chờ API (${m.field})` : "Threads Insights"}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* AI Optimization Recommendations */}
      {recommendations && (
        <Card className="border-emerald-200 bg-emerald-50/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-emerald-700" />
              Đề xuất tối ưu nội dung từ AI (dựa trên dữ liệu thật)
            </CardTitle>
            {recommendations.executiveSummary && (
              <CardDescription className="text-zinc-700">
                {recommendations.executiveSummary}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2 text-xs">
            {recommendations.topWinningPatterns && (
              <div className="space-y-1.5 rounded-lg border border-stone-200 bg-white p-3.5">
                <div className="font-semibold text-zinc-900">
                  Mẫu nội dung hiệu quả nhất
                </div>
                <ul className="list-disc space-y-1 pl-4 text-zinc-700">
                  {recommendations.topWinningPatterns.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
            {recommendations.nextContentExperiments && (
              <div className="space-y-1.5 rounded-lg border border-stone-200 bg-white p-3.5">
                <div className="font-semibold text-zinc-900">
                  Thử nghiệm nội dung tiếp theo
                </div>
                <ul className="space-y-2 text-zinc-700">
                  {recommendations.nextContentExperiments.map((exp, i) => (
                    <li key={i}>
                      <strong>{exp.idea}</strong> — {exp.why}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Charts: Category Distribution & Best Posting Hours */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-zinc-500" />
              Phân bổ &amp; Tương tác theo nhóm nội dung
            </CardTitle>
            <CardDescription>
              Tổng hợp trực tiếp từ bài viết trong PostgreSQL và Threads Insights.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(data?.byCategory ?? []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-stone-200 p-6 text-center text-xs text-zinc-500">
                Chưa có bài viết nào được phân loại.
              </div>
            ) : (
              <div className="space-y-3">
                {data?.byCategory.map((cat) => (
                  <div key={cat.category} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium capitalize text-zinc-800">
                        {cat.category.replace("_", " ")}
                      </span>
                      <span className="font-mono text-zinc-500">
                        {cat.totalPosts} bài ({cat.publishedCount} đã đăng)
                        {cat.engagementRatePct !== null
                          ? ` · ER ${cat.engagementRatePct}%`
                          : ""}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-zinc-900"
                        style={{
                          width: `${Math.round((cat.totalPosts / maxCatPosts) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-zinc-500" />
              Khung giờ đăng hiệu quả
            </CardTitle>
            <CardDescription>
              Tính toán từ thời điểm xuất bản thực tế &amp; lượt tương tác API.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(data?.byHour ?? []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-stone-200 p-6 text-center text-xs text-zinc-500">
                Chưa có bài đã xuất bản để thống kê khung giờ.
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {data?.byHour.map((h) => (
                  <div
                    key={h.hour}
                    className="flex items-center justify-between rounded-lg border border-stone-200/80 px-3 py-2"
                  >
                    <span className="font-mono font-semibold text-zinc-900">
                      {h.label}
                    </span>
                    <span className="text-zinc-500">{h.postCount} bài</span>
                    <Badge variant="secondary" className="font-mono">
                      {h.avgInteractions !== null
                        ? `${h.avgInteractions} tương tác/bài`
                        : "N/A"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Per-Post Performance Table */}
      <Card>
        <CardHeader>
          <CardTitle>Hiệu suất từng bài viết đã xuất bản</CardTitle>
          <CardDescription>
            Hiển thị chỉ số từ bảng <code className="font-mono text-xs">post_analytics_snapshots</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(data?.postPerformance ?? []).length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/50 p-8 text-center text-xs text-zinc-500">
              Chưa có bài viết nào ở trạng thái Published. Sau khi xuất bản qua Meta Threads API ở Publishing Center, hiệu suất từng bài sẽ xuất hiện tại đây.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 text-zinc-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Bài viết</th>
                    <th className="px-2 py-2 font-medium">Nhóm</th>
                    <th className="px-2 py-2 text-right font-medium">Views</th>
                    <th className="px-2 py-2 text-right font-medium">Likes</th>
                    <th className="px-2 py-2 text-right font-medium">Replies</th>
                    <th className="px-2 py-2 text-right font-medium">Reposts</th>
                    <th className="px-2 py-2 text-right font-medium">ER %</th>
                    <th className="py-2 pl-2 text-right font-medium">Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {data?.postPerformance.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-4 font-medium text-zinc-900">
                        {row.title}
                      </td>
                      <td className="px-2 py-2.5 text-zinc-500">
                        {row.category ?? "—"}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono">
                        {row.metrics.views ?? "N/A"}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono">
                        {row.metrics.likes ?? "N/A"}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono">
                        {row.metrics.replies ?? "N/A"}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono">
                        {row.metrics.reposts ?? "N/A"}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono">
                        {row.metrics.engagementRatePct !== null
                          ? `${row.metrics.engagementRatePct}%`
                          : "N/A"}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        {row.threadsPermalink ? (
                          <a
                            href={row.threadsPermalink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-950"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
