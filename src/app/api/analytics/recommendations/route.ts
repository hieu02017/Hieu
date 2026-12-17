import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { contentPosts, postAnalyticsSnapshots } from "@/db/schema";
import {
  AINotConfiguredError,
  extractJsonObject,
  resolveActiveAIProvider,
} from "@/lib/ai/resolve-provider";
import { recordActivity } from "@/lib/activity";

export async function POST() {
  try {
    const { workspace } = await requireAuth();
    const ai = await resolveActiveAIProvider(workspace.id);

    const [posts, snapshots] = await Promise.all([
      db
        .select()
        .from(contentPosts)
        .where(eq(contentPosts.workspaceId, workspace.id))
        .orderBy(desc(contentPosts.publishedAt))
        .limit(30),
      db
        .select()
        .from(postAnalyticsSnapshots)
        .where(eq(postAnalyticsSnapshots.workspaceId, workspace.id))
        .orderBy(desc(postAnalyticsSnapshots.fetchedAt))
        .limit(50),
    ]);

    const published = posts.filter((p) => p.status === "published");
    if (published.length === 0 || snapshots.length === 0) {
      return NextResponse.json(
        {
          error:
            "Chưa có dữ liệu hiệu suất thực tế từ Meta Threads Insights API. Hãy xuất bản bài và bấm 'Đồng bộ Threads Insights' trước khi yêu cầu AI phân tích hiệu suất (hệ thống không phân tích trên số liệu giả).",
        },
        { status: 412 }
      );
    }

    const latestByPost = new Map<string, (typeof snapshots)[number]>();
    for (const s of snapshots) {
      if (!latestByPost.has(s.postId)) latestByPost.set(s.postId, s);
    }

    const dataset = published
      .map((p) => {
        const s = latestByPost.get(p.id);
        if (!s) return null;
        return {
          title: p.title,
          category: p.category,
          postType: p.postType,
          publishedAt: p.publishedAt?.toISOString() ?? null,
          views: s.views,
          likes: s.likes,
          replies: s.replies,
          reposts: s.reposts,
          quotes: s.quotes,
        };
      })
      .filter(Boolean);

    const aiRes = await ai.adapter.generate({
      systemPrompt: `Bạn là chuyên gia phân tích tăng trưởng Meta Threads (Growth & Content Analyst).
Chỉ dựa vào dữ liệu thực tế được cung cấp (tuyệt đối không bịa thêm số liệu cho các trường null).
Trả về DUY NHẤT JSON:
{
  "executiveSummary": "Nhận định tổng quan 2-3 câu dựa trên dữ liệu thật",
  "topWinningPatterns": ["Điểm mạnh 1", "Điểm mạnh 2", "Điểm mạnh 3"],
  "postingTimingAdvice": "Nhận xét về khung giờ đăng dựa trên dữ liệu",
  "nextContentExperiments": [
    { "idea": "Đề xuất thử nghiệm tiếp theo", "why": "Lý do từ dữ liệu hiệu suất" }
  ]
}`,
      userPrompt: `Workspace: ${workspace.name} (${workspace.niche})\nDữ liệu hiệu suất bài đã đăng:\n${JSON.stringify(dataset, null, 2)}`,
      temperature: 0.5,
      jsonMode: ai.provider !== "anthropic",
    });

    const recommendations = extractJsonObject<Record<string, unknown>>(
      aiRes.content
    );

    await recordActivity({
      workspaceId: workspace.id,
      action: "analytics.ai_recommendations",
      entityType: "analytics",
      summary: `AI (${ai.provider}/${ai.model}) đã phân tích ${dataset.length} bài xuất bản và đề xuất tối ưu nội dung.`,
    });

    return NextResponse.json({
      analyzedPostsCount: dataset.length,
      providerUsed: `${ai.provider}/${ai.model}`,
      recommendations,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    if (error instanceof AINotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 412 }
      );
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể chạy phân tích AI.",
      },
      { status: 500 }
    );
  }
}
