import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { brandVoices } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

const patchBrandVoiceSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(800).optional(),
  toneTags: z.array(z.string().trim().min(1)).optional(),
  vocabularyDos: z.array(z.string().trim().min(1)).optional(),
  vocabularyDonts: z.array(z.string().trim().min(1)).optional(),
  sentenceRhythm: z.string().trim().max(500).optional(),
  hookStyle: z.string().trim().max(500).optional(),
  emojiPolicy: z.enum(["none", "minimal", "expressive"]).optional(),
  samplePosts: z.array(z.string().trim().min(1)).optional(),
  isDefault: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchBrandVoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu cập nhật Brand Voice không hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    if (parsed.data.isDefault) {
      await db
        .update(brandVoices)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(brandVoices.workspaceId, workspace.id));
    }

    const [updated] = await db
      .update(brandVoices)
      .set({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .where(
        and(eq(brandVoices.id, id), eq(brandVoices.workspaceId, workspace.id))
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy hồ sơ Brand Voice." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "brand_voice.updated",
      entityType: "brand_voice",
      entityId: updated.id,
      summary: `Cập nhật Brand Voice "${updated.name}".`,
    });

    return NextResponse.json({ brandVoice: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể cập nhật Brand Voice.",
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
      .delete(brandVoices)
      .where(
        and(eq(brandVoices.id, id), eq(brandVoices.workspaceId, workspace.id))
      )
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy Brand Voice cần xóa." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "brand_voice.deleted",
      entityType: "brand_voice",
      entityId: deleted.id,
      summary: `Đã xóa Brand Voice "${deleted.name}".`,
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
            : "Không thể xóa Brand Voice.",
      },
      { status: 500 }
    );
  }
}
