import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import {
  contentIdeas,
  contentPillars,
  contentPosts,
  postAnalyticsSnapshots,
} from "@/db/schema";
import {
  AINotConfiguredError,
  extractJsonObject,
  resolveActiveAIProvider,
} from "@/lib/ai/resolve-provider";
import { recordActivity } from "@/lib/activity";

const planSchema = z.object({
  horizonDays: z.enum(["7", "30", "90"]).transform(Number),
  postsPerWeek: z.number().int().min(1).max(14).default(5),
  focusNote: z.string().trim().max(500).optional().default(""),
});

interface PlannedItem {
  dayOffset: number;
  title: string;
  category:
    | "viral"
    | "educational"
    | "personal_branding"
    | "engagement"
    | "storytelling"
    | "controversial"
    | "trend";
  pillarName?: string;
  insight: string;
  angle: string;
  suggestedHook: string;
  goal: string;
  format: "short_post" | "long_post" | "thread_chain";
}

const VALID_CATEGORIES = new Set([
  "viral",
  "educational",
  "personal_branding",
  "engagement",
  "storytelling",
  "controversial",
  "trend",
]);
const VALID_FORMATS = new Set(["short_post", "long_post", "thread_chain"]);

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = planSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tham số kế hoạch chiến lược không hợp lệ." },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const ai = await resolveActiveAIProvider(workspace.id);
    const { horizonDays, postsPerWeek, focusNote } = parsed.data;

    // Cap batch generation to reasonable token-safe count (up to 18 key slots distributed across horizon)
    const plannedCount = Math.min(
      18,
      Math.max(4, Math.round((horizonDays / 7) * postsPerWeek))
    );

    const [pillars, existingIdeas, topSnapshots] = await Promise.all([
      db
        .select()
        .from(contentPillars)
        .where(eq(contentPillars.workspaceId, workspace.id)),
      db
        .select({ title: contentIdeas.title })
        .from(contentIdeas)
        .where(eq(contentIdeas.workspaceId, workspace.id))
        .orderBy(desc(contentIdeas.createdAt))
        .limit(30),
      db
        .select({
          postId: postAnalyticsSnapshots.postId,
          views: postAnalyticsSnapshots.views,
          likes: postAnalyticsSnapshots.likes,
          replies: postAnalyticsSnapshots.replies,
        })
        .from(postAnalyticsSnapshots)
        .where(eq(postAnalyticsSnapshots.workspaceId, workspace.id))
        .orderBy(desc(postAnalyticsSnapshots.fetchedAt))
        .limit(10),
    ]);

    const publishedPosts =
      topSnapshots.length > 0
        ? await db
            .select({ id: contentPosts.id, title: contentPosts.title, category: contentPosts.category })
            .from(contentPosts)
            .where(eq(contentPosts.workspaceId, workspace.id))
        : [];

    const perfNotes = topSnapshots
      .map((s) => {
        const p = publishedPosts.find((x) => x.id === s.postId);
        return p
          ? `- "${p.title}" (${p.category ?? "n/a"}): views=${s.views ?? "N/A"}, likes=${s.likes ?? "N/A"}, replies=${s.replies ?? "N/A"}`
          : null;
      })
      .filter(Boolean);

    const aiRes = await ai.adapter.generate({
      systemPrompt: `Bạn là Giám đốc chiến lược nội dung Meta Threads (Content Strategist).
Hãy xây dựng kế hoạch nội dung ${horizonDays} ngày gồm ${plannedCount} chủ đề rải đều từ dayOffset = 0 đến dayOffset = ${horizonDays - 1}, bám sát Content Pillars và tránh lặp chủ đề cũ.

LUÔN trả về DUY NHẤT JSON hợp lệ:
{
  "strategyOverview": "Tóm tắt chiến lược & tần suất khuyến nghị (2-3 câu)",
  "recommendedFrequency": "VD: 5 bài/tuần vào khung 11:30 và 20:30",
  "items": [
    {
      "dayOffset": 0,
      "title": "Tiêu đề bài",
      "category": "viral | educational | personal_branding | engagement | storytelling | controversial | trend",
      "pillarName": "Tên Content Pillar khớp nhất (nếu có)",
      "insight": "Insight cốt lõi",
      "angle": "Góc khai thác",
      "suggestedHook": "Câu mở đầu mạnh",
      "goal": "Mục tiêu",
      "format": "short_post | long_post | thread_chain"
    }
  ]
}`,
      userPrompt: [
        `Workspace: ${workspace.name}`,
        `Lĩnh vực: ${workspace.niche || focusNote || "Thương hiệu cá nhân & chia sẻ kiến thức"}`,
        `Độc giả: ${workspace.targetAudience || "Người dùng Threads Việt Nam"}`,
        `Mục tiêu: ${workspace.contentGoals || "Tăng trưởng follower và tương tác"}`,
        focusNote ? `Ưu tiên chiến dịch: ${focusNote}` : "",
        pillars.length > 0
          ? `Content Pillars & tỷ lệ mục tiêu:\n${pillars.map((p) => `- ${p.name} (${p.targetRatioPct}%): ${p.description}`).join("\n")}`
          : "",
        perfNotes.length > 0
          ? `Hiệu suất bài đã đăng gần đây (dữ liệu thật):\n${perfNotes.join("\n")}`
          : "",
        existingIdeas.length > 0
          ? `Chủ đề đã khai thác (tránh lặp):\n${existingIdeas.map((i) => `- ${i.title}`).join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      temperature: 0.75,
      maxTokens: 3800,
      jsonMode: ai.provider !== "anthropic",
    });

    const parsedPlan = extractJsonObject<{
      strategyOverview?: string;
      recommendedFrequency?: string;
      items?: PlannedItem[];
    }>(aiRes.content);

    const rawItems = Array.isArray(parsedPlan.items) ? parsedPlan.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: "AI không trả về lịch nội dung hợp lệ." },
        { status: 502 }
      );
    }

    const baseDate = new Date();
    const savedIdeas = [];

    for (let i = 0; i < rawItems.length; i++) {
      const item = rawItems[i];
      const offset = Math.max(
        0,
        Math.min(horizonDays - 1, Number(item.dayOffset ?? i))
      );
      const target = new Date(baseDate);
      target.setDate(baseDate.getDate() + offset);
      const scheduledDate = target.toISOString().slice(0, 10);

      const matchedPillar = item.pillarName
        ? pillars.find(
            (p) =>
              p.name.toLowerCase() === item.pillarName?.trim().toLowerCase()
          )
        : null;

      const [saved] = await db
        .insert(contentIdeas)
        .values({
          workspaceId: workspace.id,
          pillarId: matchedPillar?.id ?? null,
          title: String(item.title || `Kế hoạch ngày ${offset + 1}`).trim(),
          category: VALID_CATEGORIES.has(item.category)
            ? item.category
            : "educational",
          insight: String(item.insight || "").trim() || "Insight chiến lược",
          targetAudience: workspace.targetAudience || "Độc giả mục tiêu",
          angle: String(item.angle || "").trim() || "Góc khai thác kế hoạch",
          suggestedHook:
            String(item.suggestedHook || item.title || "").trim(),
          goal: String(item.goal || workspace.contentGoals || "Tăng tương tác").trim(),
          format: VALID_FORMATS.has(item.format) ? item.format : "short_post",
          scoreNovelty: 82,
          scoreEngagement: 80,
          scoreBrandFit: 85,
          scoreShareability: 78,
          scoreOverall: 81,
          scheduledDate,
          status: "scheduled",
          sourceContext: `strategy_plan_${horizonDays}d:${ai.provider}/${ai.model}`,
        })
        .returning();

      savedIdeas.push(saved);
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "strategy.plan_generated",
      entityType: "content_idea",
      summary: `AI đã tạo kế hoạch chiến lược ${horizonDays} ngày với ${savedIdeas.length} đầu mục trên Content Calendar.`,
      metadata: {
        horizonDays,
        count: savedIdeas.length,
        provider: ai.provider,
      },
    });

    return NextResponse.json({
      strategyOverview: parsedPlan.strategyOverview ?? "",
      recommendedFrequency: parsedPlan.recommendedFrequency ?? "",
      createdCount: savedIdeas.length,
      ideas: savedIdeas,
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
            : "Không thể tạo kế hoạch chiến lược.",
      },
      { status: 500 }
    );
  }
}
