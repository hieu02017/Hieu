import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { contentPillars } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

const patchPillarSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  targetRatioPct: z.number().int().min(5).max(100).optional(),
  colorToken: z.enum(["zinc", "emerald", "amber", "sky", "rose"]).optional(),
  keywords: z.array(z.string().trim().min(1)).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchPillarSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật Pillar không hợp lệ." },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const [updated] = await db
      .update(contentPillars)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(
        and(
          eq(contentPillars.id, id),
          eq(contentPillars.workspaceId, workspace.id)
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy Content Pillar." },
        { status: 404 }
      );
    }

    return NextResponse.json({ pillar: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể cập nhật Content Pillar.",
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
      .delete(contentPillars)
      .where(
        and(
          eq(contentPillars.id, id),
          eq(contentPillars.workspaceId, workspace.id)
        )
      )
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy Content Pillar." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "pillar.deleted",
      entityType: "content_pillar",
      entityId: deleted.id,
      summary: `Đã xóa Content Pillar "${deleted.name}".`,
    });

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể xóa Content Pillar.",
      },
      { status: 500 }
    );
  }
}
