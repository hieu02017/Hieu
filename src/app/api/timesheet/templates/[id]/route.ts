import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { pageTaskTemplates } from "@/db/schema";
import { authErrorResponse, requireAdmin } from "@/lib/auth";

const patchTemplateSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(400).optional(),
  platform: z
    .enum(["general", "threads", "facebook", "instagram", "tiktok"])
    .optional(),
  targetCount: z.number().int().min(1).max(50).optional(),
  isRequired: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { workspace } = await requireAdmin();
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu cập nhật task mẫu chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(pageTaskTemplates)
      .set({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(pageTaskTemplates.id, id),
          eq(pageTaskTemplates.workspaceId, workspace.id)
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy task mẫu." },
        { status: 404 }
      );
    }

    return NextResponse.json({ template: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể cập nhật task mẫu.",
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
    const { workspace } = await requireAdmin();
    const { id } = await context.params;

    const [deleted] = await db
      .delete(pageTaskTemplates)
      .where(
        and(
          eq(pageTaskTemplates.id, id),
          eq(pageTaskTemplates.workspaceId, workspace.id)
        )
      )
      .returning({ id: pageTaskTemplates.id });

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy task mẫu cần xóa." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể xóa task mẫu.",
      },
      { status: 500 }
    );
  }
}
