import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import {
  brandVoices,
  contentIdeas,
  contentPosts,
  postSegments,
} from "@/db/schema";
import {
  AINotConfiguredError,
  extractJsonObject,
  resolveActiveAIProvider,
} from "@/lib/ai/resolve-provider";
import {
  buildBrandVoiceFewShotBlock,
  VIETNAMESE_ANTI_AI_SLOP_RULES,
} from "@/lib/ai/anti-slop";
import { analyzePostQuality, THREADS_MAX_CHARS } from "@/lib/content/quality";
import { loadPostsWithSegments } from "@/app/api/posts/route";
import { recordActivity } from "@/lib/activity";

const generateWriterSchema = z.object({
  prompt: z.string().trim().min(5, "Vui lòng nhập yêu cầu viết bài chi tiết hơn").max(2500),
  ideaId: z.string().uuid().nullable().optional(),
  brandVoiceId: z.string().uuid().nullable().optional(),
  pillarId: z.string().uuid().nullable().optional(),
  format: z.enum(["auto", "short_post", "long_post", "thread_chain"]).default("auto"),
  variants: z.number().int().min(1).max(3).default(1),
  optimizeHook: z.boolean().default(true),
  saveDirectly: z.boolean().default(true),
});

interface RawWriterDraft {
  title: string;
  styleLabel?: string;
  category?:
    | "viral"
    | "educational"
    | "personal_branding"
    | "engagement"
    | "storytelling"
    | "controversial"
    | "trend";
  segments: string[];
  hookNotes?: string;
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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = generateWriterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Yêu cầu viết bài chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const ai = await resolveActiveAIProvider(workspace.id);
    const input = parsed.data;

    const [ideaRow, voiceRow, existingPosts] = await Promise.all([
      input.ideaId
        ? db
            .select()
            .from(contentIdeas)
            .where(
              and(
                eq(contentIdeas.id, input.ideaId),
                eq(contentIdeas.workspaceId, workspace.id)
              )
            )
            .limit(1)
            .then((r) => r[0] ?? null)
        : Promise.resolve(null),
      input.brandVoiceId
        ? db
            .select()
            .from(brandVoices)
            .where(
              and(
                eq(brandVoices.id, input.brandVoiceId),
                eq(brandVoices.workspaceId, workspace.id)
              )
            )
            .limit(1)
            .then((r) => r[0] ?? null)
        : db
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
      loadPostsWithSegments(workspace.id),
    ]);

    const voiceBlock = buildBrandVoiceFewShotBlock(voiceRow);

    const formatInstruction =
      input.format === "auto"
        ? "Tự suy luận theo yêu cầu người dùng (xin N bài riêng thì tạo N phần tử trong mảng drafts; xin chuỗi bài nhiều phần thì chia segments mạch lạc)."
        : input.format === "thread_chain"
          ? "Viết chuỗi Thread nhiều phần (3–5 phần nối tiếp tự nhiên, mỗi phần 1 ý thực tế, không đánh số kiểu '1/5:' trừ khi bài mẫu có dùng)."
          : input.format === "long_post"
            ? "Viết bài sâu, thực dụng (khoảng 300–470 ký tự trong 1 phần, hoặc tách 2 phần nếu vượt 470 ký tự)."
            : "Viết ngắn gọn, đi thẳng vào điểm mấu chốt (100–280 ký tự, 1 phần).";

    const systemPrompt = `Bạn là người viết thuê (ghostwriter) ẩn danh — nhiệm vụ duy nhất của bạn là viết bài Threads **giống hệt chính tác giả của các bài mẫu**, đời thực, thực dụng, đọc lên không ai nhận ra có AI nhúng tay.

${voiceBlock}

${VIETNAMESE_ANTI_AI_SLOP_RULES}

YÊU CẦU KỸ THUẬT:
1. Mỗi phần (segment) KHÔNG VƯỢT QUÁ ${THREADS_MAX_CHARS} ký tự.
2. ${input.optimizeHook ? "Dòng đầu tiên vào thẳng vấn đề/tình huống cụ thể (<110 ký tự) để người đọc dừng lướt một cách tự nhiên — KHÔNG dùng câu giật tít rẻ tiền hay câu hỏi rập khuôn." : "Mở đầu tự nhiên đúng mạch bài mẫu."}
3. ${formatInstruction}
4. Tạo ${input.variants} phiên bản trong mảng "drafts" (nếu prompt người dùng yêu cầu số bài cụ thể như "Viết 5 Threads...", tạo đúng số bài đó).
5. Trước khi xuất JSON, TỰ ĐỌC LẠI từng câu: câu nào nghe sến, chung chung, triết lý suông hoặc giống văn ChatGPT dịch từ tiếng Anh → BẮT BUỘC viết lại cho gọn, thẳng và đời hơn.
6. Ngôn ngữ: ${workspace.defaultLanguage === "en" ? "English" : workspace.defaultLanguage === "bilingual" ? "Tiếng Việt đời thường pha thuật ngữ tiếng Anh tự nhiên" : "Tiếng Việt đời thường, tự nhiên"}.

LUÔN trả về DUY NHẤT một JSON object hợp lệ:
{
  "drafts": [
    {
      "title": "Tiêu đề quản trị ngắn gọn",
      "styleLabel": "Góc tiếp cận ngắn gọn",
      "category": "viral | educational | personal_branding | engagement | storytelling | controversial | trend",
      "segments": ["Nội dung phần 1 (<= 500 ký tự)"],
      "hookNotes": "1 câu ngắn giải thích điểm thực dụng/mở đầu của bài"
    }
  ]
}`;

    const userPrompt = [
      `YÊU CẦU CỤ THỂ:\n${input.prompt}`,
      workspace.niche ? `Lĩnh vực: ${workspace.niche}` : "",
      workspace.targetAudience
        ? `Người đọc mục tiêu: ${workspace.targetAudience}`
        : "",
      ideaRow
        ? `Ý TƯỞNG GỐC:\n- Tiêu đề: ${ideaRow.title}\n- Insight: ${ideaRow.insight}\n- Góc khai thác: ${ideaRow.angle}\n- Mở đầu gợi ý: ${ideaRow.suggestedHook}\n- Mục tiêu: ${ideaRow.goal}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const aiRes = await ai.adapter.generate({
      systemPrompt,
      userPrompt,
      temperature: 0.72,
      maxTokens: 3600,
      jsonMode: ai.provider !== "anthropic",
    });

    const parsedJson = extractJsonObject<{ drafts?: RawWriterDraft[] }>(
      aiRes.content
    );
    const rawDrafts = Array.isArray(parsedJson.drafts)
      ? parsedJson.drafts
      : [];

    if (rawDrafts.length === 0) {
      return NextResponse.json(
        { error: "AI không trả về bản thảo hợp lệ. Vui lòng thử lại." },
        { status: 502 }
      );
    }

    const existingForDedup = existingPosts.map((p) => ({
      id: p.id,
      title: p.title,
      combinedBody: p.segments.map((s) => s.body).join("\n"),
    }));

    const defaultAiStatus = workspace.requireApprovalForAi
      ? "pending_approval"
      : "draft";

    const savedPosts = [];

    for (const draft of rawDrafts) {
      const cleanSegments = (Array.isArray(draft.segments) ? draft.segments : [])
        .map((s) => String(s || "").trim())
        .filter((s) => s.length > 0);
      if (cleanSegments.length === 0) continue;

      const quality = analyzePostQuality(cleanSegments, existingForDedup);
      const category =
        draft.category && VALID_CATEGORIES.has(draft.category)
          ? draft.category
          : ideaRow?.category ?? null;
      const title =
        String(draft.title || "").trim() ||
        cleanSegments[0].split("\n")[0].slice(0, 90);
      const postType = cleanSegments.length > 1 ? "thread_chain" : "single";

      if (input.saveDirectly) {
        const [created] = await db
          .insert(contentPosts)
          .values({
            workspaceId: workspace.id,
            ideaId: ideaRow?.id ?? null,
            brandVoiceId: voiceRow?.id ?? null,
            pillarId: input.pillarId ?? ideaRow?.pillarId ?? null,
            title,
            postType,
            category,
            status: defaultAiStatus,
            sourcePrompt: input.prompt,
            qualityChecks: {
              ...quality,
              styleLabel: draft.styleLabel ?? null,
              hookNotes: draft.hookNotes ?? null,
              providerUsed: `${ai.provider}/${ai.model}`,
            } as Record<string, unknown>,
            createdByAi: true,
          })
          .returning();

        const createdSegs = await db
          .insert(postSegments)
          .values(
            cleanSegments.map((segBody, idx) => ({
              postId: created.id,
              orderIndex: idx,
              body: segBody,
              charCount: segBody.length,
              mediaType: "none" as const,
            }))
          )
          .returning();

        savedPosts.push({ ...created, segments: createdSegs });
        existingForDedup.push({
          id: created.id,
          title: created.title,
          combinedBody: cleanSegments.join("\n"),
        });
      }
    }

    if (ideaRow && savedPosts.length > 0) {
      await db
        .update(contentIdeas)
        .set({ status: "converted", updatedAt: new Date() })
        .where(eq(contentIdeas.id, ideaRow.id));
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "writer.ai_generated",
      entityType: "content_post",
      summary: `AI Writer (${ai.provider}/${ai.model}) tạo ${savedPosts.length} bài viết theo Brand Voice "${voiceRow?.name ?? "Mặc định"}".`,
      metadata: {
        count: savedPosts.length,
        brandVoice: voiceRow?.name ?? null,
        status: defaultAiStatus,
      },
    });

    return NextResponse.json({
      posts: savedPosts,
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
            : "Lỗi khi tạo bài viết bằng AI Writer.",
      },
      { status: 500 }
    );
  }
}
