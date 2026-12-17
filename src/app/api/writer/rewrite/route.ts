import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { brandVoices, contentPosts, postSegments } from "@/db/schema";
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

const rewriteSchema = z.object({
  postId: z.string().uuid(),
  instruction: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập yêu cầu viết lại")
    .max(1000),
  brandVoiceId: z.string().uuid().nullable().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = rewriteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Yêu cầu viết lại chưa hợp lệ." },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const ai = await resolveActiveAIProvider(workspace.id);

    const [post] = await db
      .select()
      .from(contentPosts)
      .where(
        and(
          eq(contentPosts.id, parsed.data.postId),
          eq(contentPosts.workspaceId, workspace.id)
        )
      )
      .limit(1);

    if (!post) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết để viết lại." },
        { status: 404 }
      );
    }

    const segments = await db
      .select()
      .from(postSegments)
      .where(eq(postSegments.postId, post.id))
      .orderBy(asc(postSegments.orderIndex));

    const voiceId = parsed.data.brandVoiceId ?? post.brandVoiceId;
    const voice = voiceId
      ? await db
          .select()
          .from(brandVoices)
          .where(
            and(
              eq(brandVoices.id, voiceId),
              eq(brandVoices.workspaceId, workspace.id)
            )
          )
          .limit(1)
          .then((r) => r[0] ?? null)
      : await db
          .select()
          .from(brandVoices)
          .where(
            and(
              eq(brandVoices.workspaceId, workspace.id),
              eq(brandVoices.isDefault, true)
            )
          )
          .limit(1)
          .then((r) => r[0] ?? null);

    const aiRes = await ai.adapter.generate({
      systemPrompt: `Bạn là biên tập viên giúp viết lại bài Threads sao cho **hết hoàn toàn mùi AI**, thực dụng, gọn gàng và khớp đúng chất giọng của tác giả.

${buildBrandVoiceFewShotBlock(voice)}

${VIETNAMESE_ANTI_AI_SLOP_RULES}

QUY TẮC:
- Mỗi phần trong mảng "segments" <= ${THREADS_MAX_CHARS} ký tự.
- Cắt hết câu mở bài thừa, câu triết lý sáo rỗng, dấu gạch ngang dài "—", câu kêu gọi comment giả tạo.
Trả về DUY NHẤT JSON:
{
  "title": "Tiêu đề ngắn",
  "segments": ["Phần 1...", "Phần 2..."]
}`,
      userPrompt: `NỘI DUNG HIỆN TẠI:\n${segments.map((s, i) => `[Phần ${i + 1}]: ${s.body}`).join("\n\n")}\n\nYÊU CẦU VIẾT LẠI:\n${parsed.data.instruction}`,
      temperature: 0.7,
      jsonMode: ai.provider !== "anthropic",
    });

    const rewritten = extractJsonObject<{
      title?: string;
      segments?: string[];
    }>(aiRes.content);

    const cleanSegments = (rewritten.segments ?? [])
      .map((s) => String(s || "").trim())
      .filter((s) => s.length > 0);

    if (cleanSegments.length === 0) {
      return NextResponse.json(
        { error: "AI không trả về nội dung viết lại hợp lệ." },
        { status: 502 }
      );
    }

    await db.delete(postSegments).where(eq(postSegments.postId, post.id));
    const insertedSegs = await db
      .insert(postSegments)
      .values(
        cleanSegments.map((segBody, idx) => ({
          postId: post.id,
          orderIndex: idx,
          body: segBody,
          charCount: segBody.length,
          mediaType: "none" as const,
        }))
      )
      .returning();

    const allPosts = await loadPostsWithSegments(workspace.id);
    const quality = analyzePostQuality(
      cleanSegments,
      allPosts.map((p) => ({
        id: p.id,
        title: p.title,
        combinedBody: p.segments.map((s) => s.body).join("\n"),
      })),
      post.id
    );

    const [updated] = await db
      .update(contentPosts)
      .set({
        title: rewritten.title?.trim() || post.title,
        postType: cleanSegments.length > 1 ? "thread_chain" : "single",
        status: workspace.requireApprovalForAi ? "pending_approval" : "draft",
        rejectionNote: null,
        qualityChecks: quality as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, post.id))
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "writer.ai_rewritten",
      entityType: "content_post",
      entityId: post.id,
      summary: `AI đã viết lại bài "${updated.title}" theo yêu cầu: "${parsed.data.instruction.slice(0, 80)}".`,
    });

    return NextResponse.json({
      post: { ...updated, segments: insertedSegs },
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
          error instanceof Error ? error.message : "Không thể viết lại bài.",
      },
      { status: 500 }
    );
  }
}
