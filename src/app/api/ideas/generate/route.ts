import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { brandVoices, contentIdeas, contentPillars } from "@/db/schema";
import {
  AINotConfiguredError,
  extractJsonObject,
  resolveActiveAIProvider,
} from "@/lib/ai/resolve-provider";
import {
  buildBrandVoiceFewShotBlock,
  VIETNAMESE_ANTI_AI_SLOP_RULES,
} from "@/lib/ai/anti-slop";
import { fetchLegalTrendSignals } from "@/lib/trends/fetch-trends";
import { recordActivity } from "@/lib/activity";

const generateIdeasSchema = z.object({
  topicFocus: z.string().trim().max(400).optional().default(""),
  nicheOverride: z.string().trim().max(400).optional().default(""),
  audienceOverride: z.string().trim().max(600).optional().default(""),
  goalOverride: z.string().trim().max(600).optional().default(""),
  categories: z
    .array(
      z.enum([
        "viral",
        "educational",
        "personal_branding",
        "engagement",
        "storytelling",
        "controversial",
        "trend",
      ])
    )
    .optional()
    .default([]),
  count: z.number().int().min(1).max(15).default(5),
  cadence: z.enum(["none", "daily", "weekly", "monthly"]).default("weekly"),
  pillarId: z.string().uuid().nullable().optional(),
  includeTrends: z.boolean().optional().default(true),
});

interface RawGeneratedIdea {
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

function computeScheduledDate(
  index: number,
  cadence: "none" | "daily" | "weekly" | "monthly"
): string | null {
  if (cadence === "none") return null;
  const base = new Date();
  const stepDays = cadence === "daily" ? 1 : cadence === "weekly" ? 2 : 3;
  base.setDate(base.getDate() + index * stepDays);
  return base.toISOString().slice(0, 10);
}

function clampScore(v: unknown, fallback = 75): number {
  const n = Number(v);
  if (Number.isNaN(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = generateIdeasSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Tham số tạo ý tưởng không hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const ai = await resolveActiveAIProvider(workspace.id);
    const input = parsed.data;

    const niche = input.nicheOverride || workspace.niche || input.topicFocus;
    if (!niche) {
      return NextResponse.json(
        {
          error:
            "Vui lòng nhập chủ đề trọng tâm hoặc cập nhật Lĩnh vực hoạt động trong Settings trước khi sinh ý tưởng.",
        },
        { status: 400 }
      );
    }

    const [recentIdeas, pillars, defaultVoice] = await Promise.all([
      db
        .select({ title: contentIdeas.title, angle: contentIdeas.angle })
        .from(contentIdeas)
        .where(eq(contentIdeas.workspaceId, workspace.id))
        .orderBy(desc(contentIdeas.createdAt))
        .limit(25),
      db
        .select()
        .from(contentPillars)
        .where(eq(contentPillars.workspaceId, workspace.id)),
      db
        .select()
        .from(brandVoices)
        .where(
          and(
            eq(brandVoices.workspaceId, workspace.id),
            eq(brandVoices.isDefault, true)
          )
        )
        .limit(1)
        .then((r) => r[0] ?? null),
    ]);

    const trendResult = input.includeTrends
      ? await fetchLegalTrendSignals(
          input.topicFocus || niche,
          workspace.defaultLanguage
        )
      : { signals: [], note: "Đã tắt truy vấn xu hướng RSS." };

    const selectedPillar = input.pillarId
      ? pillars.find((p) => p.id === input.pillarId)
      : null;

    const categoryInstruction =
      input.categories.length > 0
        ? `Chỉ sử dụng các category trong danh sách: ${input.categories.join(", ")}.`
        : "Phân bổ đa dạng trong 7 category: viral, educational, personal_branding, engagement, storytelling, controversial, trend.";

    const systemPrompt = `Bạn là cộng sự lên ý tưởng nội dung thực chiến cho kênh Threads — KHÔNG phải copywriter viết văn mẫu lý thuyết.
Nhiệm vụ: Đề xuất chính xác ${input.count} ý tưởng Threads THỰC DỤNG, CỤ THỂ, có tình huống đời thật hoặc bài học áp dụng được ngay, tránh lặp ý tưởng cũ.
Ngôn ngữ viết: ${workspace.defaultLanguage === "en" ? "English" : workspace.defaultLanguage === "bilingual" ? "Tiếng Việt tự nhiên kết hợp thuật ngữ tiếng Anh hợp lý" : "Tiếng Việt đời thường, thẳng thắn, tự nhiên"}.
${categoryInstruction}

${buildBrandVoiceFewShotBlock(defaultVoice)}

${VIETNAMESE_ANTI_AI_SLOP_RULES}

LUÔN trả về DUY NHẤT một JSON object hợp lệ đúng cấu trúc sau:
{
  "ideas": [
    {
      "title": "Tiêu đề ngắn gọn, nói thẳng vào tình huống cụ thể",
      "category": "viral | educational | personal_branding | engagement | storytelling | controversial | trend",
      "insight": "Sự thật đời thực / vấn đề cụ thể mà người đọc đang gặp phải",
      "targetAudience": "Nhóm độc giả cụ thể",
      "angle": "Góc nhìn thực chiến, có dẫn chứng/tình huống thật thay vì nói lý thuyết chung chung",
      "suggestedHook": "Câu mở đầu 1-2 dòng đúng chất giọng tác giả (KHÔNG dùng công thức 'Không phải A, mà là B' hay câu giật tít sáo rỗng)",
      "goal": "Mục tiêu thực tế của bài viết",
      "format": "short_post | long_post | thread_chain",
      "scoreNovelty": 0-100,
      "scoreEngagement": 0-100,
      "scoreBrandFit": 0-100,
      "scoreShareability": 0-100
    }
  ]
}`;

    const userPrompt = [
      `Lĩnh vực (Niche): ${niche}`,
      `Chân dung độc giả: ${input.audienceOverride || workspace.targetAudience || "Người dùng Threads quan tâm lĩnh vực này"}`,
      `Mục tiêu nội dung: ${input.goalOverride || workspace.contentGoals || "Tăng tương tác tự nhiên và xây dựng uy tín thương hiệu"}`,
      input.topicFocus ? `Chủ đề ưu tiên đợt này: ${input.topicFocus}` : "",
      selectedPillar
        ? `Content Pillar: ${selectedPillar.name} (${selectedPillar.description})`
        : "",
      trendResult.signals.length > 0
        ? `Tín hiệu xu hướng công khai hợp pháp gần đây:\n${trendResult.signals.map((s) => `- ${s.title} (${s.source})`).join("\n")}`
        : "",
      recentIdeas.length > 0
        ? `CÁC Ý TƯỞNG ĐÃ CÓ (TUYỆT ĐỐI KHÔNG TRÙNG LẶP):\n${recentIdeas.map((i) => `- ${i.title}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const aiRes = await ai.adapter.generate({
      systemPrompt,
      userPrompt,
      temperature: 0.8,
      maxTokens: 3200,
      jsonMode: ai.provider !== "anthropic",
    });

    const parsedJson = extractJsonObject<{ ideas?: RawGeneratedIdea[] }>(
      aiRes.content
    );
    const rawIdeas = Array.isArray(parsedJson.ideas) ? parsedJson.ideas : [];

    if (rawIdeas.length === 0) {
      return NextResponse.json(
        {
          error:
            "AI không trả về danh sách ý tưởng hợp lệ. Vui lòng thử lại hoặc đổi model.",
        },
        { status: 502 }
      );
    }

    const existingTitlesLower = new Set(
      recentIdeas.map((r) => r.title.trim().toLowerCase())
    );
    const insertedIdeas = [];

    for (let idx = 0; idx < rawIdeas.length; idx++) {
      const item = rawIdeas[idx];
      const title = String(item.title || "").trim();
      if (!title || existingTitlesLower.has(title.toLowerCase())) {
        continue;
      }
      existingTitlesLower.add(title.toLowerCase());

      const category = VALID_CATEGORIES.has(item.category)
        ? item.category
        : "viral";
      const format = VALID_FORMATS.has(item.format)
        ? item.format
        : "short_post";
      const scoreNovelty = clampScore(item.scoreNovelty);
      const scoreEngagement = clampScore(item.scoreEngagement);
      const scoreBrandFit = clampScore(item.scoreBrandFit);
      const scoreShareability = clampScore(item.scoreShareability);
      const scoreOverall = Math.round(
        (scoreNovelty + scoreEngagement + scoreBrandFit + scoreShareability) / 4
      );
      const scheduledDate = computeScheduledDate(idx, input.cadence);

      const [saved] = await db
        .insert(contentIdeas)
        .values({
          workspaceId: workspace.id,
          pillarId: input.pillarId ?? null,
          title,
          category,
          insight: String(item.insight || "").trim() || "Chưa có mô tả insight",
          targetAudience:
            String(item.targetAudience || "").trim() ||
            workspace.targetAudience ||
            "Độc giả mục tiêu",
          angle: String(item.angle || "").trim() || "Góc khai thác thực chiến",
          suggestedHook:
            String(item.suggestedHook || "").trim() || title,
          goal:
            String(item.goal || "").trim() ||
            workspace.contentGoals ||
            "Tăng tương tác",
          format,
          scoreNovelty,
          scoreEngagement,
          scoreBrandFit,
          scoreShareability,
          scoreOverall,
          scheduledDate,
          status: scheduledDate ? "scheduled" : "new",
          sourceContext:
            trendResult.signals.length > 0
              ? `ai:${ai.provider}/${ai.model}+rss(${trendResult.signals.length})`
              : `ai:${ai.provider}/${ai.model}`,
        })
        .returning();

      insertedIdeas.push(saved);
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "idea.ai_generated",
      entityType: "content_idea",
      summary: `AI (${ai.provider}/${ai.model}) đã tạo ${insertedIdeas.length} ý tưởng mới cho "${niche}".`,
      metadata: {
        count: insertedIdeas.length,
        provider: ai.provider,
        model: ai.model,
        trendSignals: trendResult.signals.length,
      },
    });

    return NextResponse.json({
      ideas: insertedIdeas,
      trendNote: trendResult.note,
      providerUsed: `${ai.provider}/${ai.model}`,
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
            : "Lỗi khi gọi AI Idea Generator.",
      },
      { status: 500 }
    );
  }
}
