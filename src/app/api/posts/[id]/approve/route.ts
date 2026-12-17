import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { authErrorResponse, requirePublisher } from "@/lib/auth";
import { contentPosts } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

export async function POST(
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

    if (post.status === "published") {
      return NextResponse.json(
        { error: "Bài viết đã được xuất bản lên Threads." },
        { status: 409 }
      );
    }

    const [updated] = await db
      .update(contentPosts)
      .set({
        status: "approved",
        rejectionNote: null,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, post.id))
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "post.approved",
      entityType: "content_post",
      entityId: updated.id,
      summary: `Đã phê duyệt bài viết "${updated.title}".`,
    });

    return NextResponse.json({ post: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể phê duyệt bài viết.",
      },
      { status: 500 }
    );
  }
}
