import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { contentIdeas } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

const patchIdeaSchema = z.object({
  title: z.string().trim().min(3).max(220).optional(),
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
    .optional(),
  insight: z.string().trim().min(3).max(1200).optional(),
  targetAudience: z.string().trim().min(2).max(500).optional(),
  angle: z.string().trim().min(3).max(800).optional(),
  suggestedHook: z.string().trim().min(3).max(500).optional(),
  goal: z.string().trim().min(2).max(400).optional(),
  format: z.enum(["short_post", "long_post", "thread_chain"]).optional(),
  pillarId: z.string().uuid().nullable().optional(),
  scheduledDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  status: z
    .enum(["new", "saved", "scheduled", "converted", "archived"])
    .optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchIdeaSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu cập nhật ý tưởng không hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const updates = { ...parsed.data };
    if (updates.scheduledDate && !updates.status) {
      updates.status = "scheduled";
    }

    const [updated] = await db
      .update(contentIdeas)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(contentIdeas.id, id),
          eq(contentIdeas.workspaceId, workspace.id)
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy ý tưởng." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "idea.updated",
      entityType: "content_idea",
      entityId: updated.id,
      summary: `Cập nhật ý tưởng "${updated.title}" (trạng thái: ${updated.status}).`,
    });

    return NextResponse.json({ idea: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể cập nhật ý tưởng.",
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
      .delete(contentIdeas)
      .where(
        and(
          eq(contentIdeas.id, id),
          eq(contentIdeas.workspaceId, workspace.id)
        )
      )
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy ý tưởng cần xóa." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "idea.deleted",
      entityType: "content_idea",
      entityId: deleted.id,
      summary: `Đã xóa ý tưởng "${deleted.title}".`,
    });

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể xóa ý tưởng.",
      },
      { status: 500 }
    );
  }
}
