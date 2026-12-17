import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requirePublisher } from "@/lib/auth";
import { contentPosts, publishJobs } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

const scheduleSchema = z.object({
  scheduledAt: z.string().datetime({ message: "Thời gian lên lịch không hợp lệ (ISO 8601)." }),
  threadsAccountId: z.string().uuid().nullable().optional(),
  socialAccountId: z.string().uuid().nullable().optional(),
  approveNow: z.boolean().optional().default(false),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = scheduleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thời gian lên lịch chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requirePublisher();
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

    if (post.status === "published" || post.status === "publishing") {
      return NextResponse.json(
        { error: "Không thể đổi lịch bài đã hoặc đang xuất bản." },
        { status: 409 }
      );
    }

    if (
      post.status !== "approved" &&
      post.status !== "scheduled" &&
      post.status !== "failed" &&
      !parsed.data.approveNow
    ) {
      return NextResponse.json(
        {
          error:
            "Bài viết chưa được phê duyệt. Hãy duyệt bài trước khi lên lịch xuất bản.",
        },
        { status: 400 }
      );
    }

    const runAt = new Date(parsed.data.scheduledAt);
    if (Number.isNaN(runAt.getTime())) {
      return NextResponse.json(
        { error: "Ngày giờ lên lịch không hợp lệ." },
        { status: 400 }
      );
    }

    // Cancel any existing queued jobs for this post
    await db
      .update(publishJobs)
      .set({ status: "canceled", updatedAt: new Date() })
      .where(
        and(eq(publishJobs.postId, post.id), eq(publishJobs.status, "queued"))
      );

    const [job] = await db
      .insert(publishJobs)
      .values({
        workspaceId: workspace.id,
        postId: post.id,
        runAt,
        status: "queued",
        attempts: 0,
        maxAttempts: 3,
      })
      .returning();

    const [updated] = await db
      .update(contentPosts)
      .set({
        status: "scheduled",
        scheduledAt: runAt,
        threadsAccountId:
          parsed.data.threadsAccountId !== undefined
            ? parsed.data.threadsAccountId
            : post.threadsAccountId,
        socialAccountId:
          parsed.data.socialAccountId !== undefined
            ? parsed.data.socialAccountId
            : post.socialAccountId,
        failureReason: null,
        rejectionNote: null,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, post.id))
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "post.scheduled",
      entityType: "content_post",
      entityId: updated.id,
      summary: `Lên lịch xuất bản bài "${updated.title}" vào lúc ${runAt.toLocaleString("vi-VN")}.`,
      metadata: { jobId: job.id, runAt: runAt.toISOString() },
    });

    return NextResponse.json({
      post: updated,
      job,
      autoPublishWarning: !workspace.autoPublishEnabled
        ? "Lưu ý: Chế độ Auto-Publish trong Settings đang TẮT. Bài sẽ giữ ở hàng đợi cho tới khi bạn bật Auto-Publish hoặc bấm Đăng ngay."
        : null,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể lên lịch đăng bài.",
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
    const { workspace } = await requirePublisher();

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

    await db
      .update(publishJobs)
      .set({ status: "canceled", updatedAt: new Date() })
      .where(
        and(eq(publishJobs.postId, post.id), eq(publishJobs.status, "queued"))
      );

    const [updated] = await db
      .update(contentPosts)
      .set({
        status: "approved",
        scheduledAt: null,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, post.id))
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "post.unscheduled",
      entityType: "content_post",
      entityId: updated.id,
      summary: `Đã hủy lịch đăng bài "${updated.title}" (chuyển về trạng thái Approved).`,
    });

    return NextResponse.json({ post: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể hủy lịch đăng.",
      },
      { status: 500 }
    );
  }
}
