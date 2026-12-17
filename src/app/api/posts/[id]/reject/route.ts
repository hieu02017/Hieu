import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requirePublisher } from "@/lib/auth";
import { contentPosts } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

const rejectSchema = z.object({
  reason: z.string().trim().min(2, "Vui lòng nhập lý do từ chối").max(600),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = rejectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Vui lòng nhập lý do từ chối (tối thiểu 2 ký tự)." },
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

    const [updated] = await db
      .update(contentPosts)
      .set({
        status: "rejected",
        rejectionNote: parsed.data.reason,
        scheduledAt: null,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, post.id))
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "post.rejected",
      entityType: "content_post",
      entityId: updated.id,
      summary: `Từ chối bài "${updated.title}": ${parsed.data.reason}`,
    });

    return NextResponse.json({ post: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể từ chối bài viết.",
      },
      { status: 500 }
    );
  }
}
