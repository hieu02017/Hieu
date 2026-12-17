import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { contentPosts, publishJobs } from "@/db/schema";
import { authErrorResponse, requirePublisher } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const markPublishedSchema = z.object({
  permalink: z
    .string()
    .trim()
    .url("Đường dẫn bài viết không hợp lệ (cần bắt đầu bằng https://)")
    .optional()
    .or(z.literal("")),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { workspace, user } = await requirePublisher();
    const { id } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = markPublishedSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Đường dẫn bài viết chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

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

    // Cancel any queued jobs for this post
    await db
      .update(publishJobs)
      .set({ status: "canceled", updatedAt: new Date() })
      .where(
        and(eq(publishJobs.postId, post.id), eq(publishJobs.status, "queued"))
      );

    const permalink = parsed.data.permalink || null;
    const [updated] = await db
      .update(contentPosts)
      .set({
        status: "published",
        publishedAt: new Date(),
        externalPermalink: permalink,
        ...(post.platform === "threads" && permalink
          ? { threadsPermalink: permalink }
          : {}),
        failureReason: null,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, post.id))
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "post.marked_published",
      entityType: "content_post",
      entityId: updated.id,
      summary: `@${user.username} đánh dấu đã đăng bài ${updated.platform.toUpperCase()}: "${updated.title}"${permalink ? ` (${permalink})` : ""}.`,
    });

    return NextResponse.json({ post: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể đánh dấu bài viết đã đăng.",
      },
      { status: 500 }
    );
  }
}
