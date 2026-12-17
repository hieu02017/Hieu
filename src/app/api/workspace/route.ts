import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { authErrorResponse, requireAdmin, requireAuth } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "Tên workspace không được để trống").max(120).optional(),
  niche: z.string().trim().max(500).optional(),
  targetAudience: z.string().trim().max(1000).optional(),
  contentGoals: z.string().trim().max(1000).optional(),
  defaultLanguage: z.enum(["vi", "en", "bilingual"]).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  autoPublishEnabled: z.boolean().optional(),
  autoPublishDailyLimit: z.number().int().min(1).max(50).optional(),
  autoPublishWindowStart: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Định dạng giờ phải là HH:MM")
    .optional(),
  autoPublishWindowEnd: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Định dạng giờ phải là HH:MM")
    .optional(),
  requireApprovalForAi: z.boolean().optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    return NextResponse.json({
      workspace: ctx.workspace,
      isAdmin: ctx.isAdmin,
      canPublish: ctx.canPublish,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải thông tin workspace.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireAdmin();
    const body = await request.json();
    const parsed = updateWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu không hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const current = ctx.workspace;
    const updates = parsed.data;

    const [updated] = await db
      .update(workspaces)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(workspaces.id, current.id))
      .returning();

    const changedKeys = Object.keys(updates);
    const isGuardrailUpdate = changedKeys.some((k) =>
      [
        "autoPublishEnabled",
        "autoPublishDailyLimit",
        "autoPublishWindowStart",
        "autoPublishWindowEnd",
        "requireApprovalForAi",
      ].includes(k)
    );

    await recordActivity({
      workspaceId: current.id,
      action: isGuardrailUpdate
        ? "workspace.guardrails_updated"
        : "workspace.profile_updated",
      entityType: "workspace",
      entityId: current.id,
      summary: isGuardrailUpdate
        ? `Cập nhật cấu hình kiểm duyệt & Auto-Publish (Auto-Publish: ${updated.autoPublishEnabled ? "BẬT" : "TẮT"}, giới hạn ${updated.autoPublishDailyLimit} bài/ngày).`
        : `Cập nhật hồ sơ thương hiệu workspace "${updated.name}".`,
      metadata: { fields: changedKeys, by: ctx.user.username },
    });

    return NextResponse.json({ workspace: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể cập nhật workspace.",
      },
      { status: 500 }
    );
  }
}
