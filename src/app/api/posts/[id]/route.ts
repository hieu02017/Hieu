import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { contentPosts, postSegments } from "@/db/schema";
import { analyzePostQuality } from "@/lib/content/quality";
import { loadPostsWithSegments } from "../route";
import { recordActivity } from "@/lib/activity";

const patchPostSchema = z.object({
  title: z.string().trim().max(200).optional(),
  platform: z.enum(["threads", "facebook", "instagram", "tiktok"]).optional(),
  contentFormat: z.string().trim().max(40).optional(),
  socialAccountId: z.string().uuid().nullable().optional(),
  category: z
    .enum([
      "viral",
      "educational",
      "personal_branding",
      "engagement",
      "storytelling",
      "controversial",
      "trend",
    ])
    .nullable()
    .optional(),
  brandVoiceId: z.string().uuid().nullable().optional(),
  pillarId: z.string().uuid().nullable().optional(),
  status: z.enum(["draft", "pending_approval"]).optional(),
  segments: z
    .array(
      z.object({
        body: z.string().trim().min(1),
        mediaType: z.enum(["none", "image", "video"]).optional().default("none"),
        mediaUrl: z.string().trim().url().nullable().optional().or(z.literal("")),
      })
    )
    .min(1)
    .max(20)
    .optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { workspace } = await requireAuth();

    const [post] = await db
      .select()
      .from(contentPosts)
      .where(
        and(eq(contentPosts.id, id), eq(contentPosts.workspaceId, workspace.id))
      )
      .limit(1);

    if (!post) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết." },
        { status: 404 }
      );
    }

    const segments = await db
      .select()
      .from(postSegments)
      .where(eq(postSegments.postId, post.id))
      .orderBy(asc(postSegments.orderIndex));

    return NextResponse.json({ post: { ...post, segments } });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể tải bài viết.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu cập nhật bài viết chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const [existingPost] = await db
      .select()
      .from(contentPosts)
      .where(
        and(eq(contentPosts.id, id), eq(contentPosts.workspaceId, workspace.id))
      )
      .limit(1);

    if (!existingPost) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết." },
        { status: 404 }
      );
    }

    if (
      existingPost.status === "published" ||
      existingPost.status === "publishing"
    ) {
      return NextResponse.json(
        { error: "Không thể chỉnh sửa bài đã hoặc đang xuất bản." },
        { status: 409 }
      );
    }

    const data = parsed.data;
    let updatedSegments = await db
      .select()
      .from(postSegments)
      .where(eq(postSegments.postId, existingPost.id))
      .orderBy(asc(postSegments.orderIndex));

    let qualityChecks = existingPost.qualityChecks;
    let postType = existingPost.postType;

    if (data.segments) {
      await db
        .delete(postSegments)
        .where(eq(postSegments.postId, existingPost.id));
      updatedSegments = await db
        .insert(postSegments)
        .values(
          data.segments.map((seg, idx) => ({
            postId: existingPost.id,
            orderIndex: idx,
            body: seg.body,
            charCount: seg.body.length,
            mediaType: seg.mediaType ?? "none",
            mediaUrl: seg.mediaUrl ? seg.mediaUrl : null,
          }))
        )
        .returning();

      postType = updatedSegments.length > 1 ? "thread_chain" : "single";
      const allPosts = await loadPostsWithSegments(workspace.id);
      qualityChecks = analyzePostQuality(
        updatedSegments.map((s) => s.body),
        allPosts.map((p) => ({
          id: p.id,
          title: p.title,
          combinedBody: p.segments.map((s) => s.body).join("\n"),
        })),
        existingPost.id
      ) as unknown as Record<string, unknown>;
    }

    const [updated] = await db
      .update(contentPosts)
      .set({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.platform !== undefined ? { platform: data.platform } : {}),
        ...(data.contentFormat !== undefined
          ? { contentFormat: data.contentFormat }
          : {}),
        ...(data.socialAccountId !== undefined
          ? { socialAccountId: data.socialAccountId }
          : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.brandVoiceId !== undefined
          ? { brandVoiceId: data.brandVoiceId }
          : {}),
        ...(data.pillarId !== undefined ? { pillarId: data.pillarId } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        postType,
        qualityChecks,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, existingPost.id))
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "post.updated",
      entityType: "content_post",
      entityId: updated.id,
      summary: `Chỉnh sửa nội dung bài "${updated.title}".`,
    });

    return NextResponse.json({
      post: { ...updated, segments: updatedSegments },
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể cập nhật bài viết.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { workspace } = await requireAuth();

    const [deleted] = await db
      .delete(contentPosts)
      .where(
        and(eq(contentPosts.id, id), eq(contentPosts.workspaceId, workspace.id))
      )
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết cần xóa." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "post.deleted",
      entityType: "content_post",
      entityId: deleted.id,
      summary: `Đã xóa bài viết "${deleted.title}".`,
    });

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể xóa bài viết.",
      },
      { status: 500 }
    );
  }
}
