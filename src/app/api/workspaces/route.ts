import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userSessions, workspaces } from "@/db/schema";
import { authErrorResponse, requireAdmin, requireAuth } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2, "Tên Page/Workspace tối thiểu 2 ký tự").max(120),
  niche: z.string().trim().max(500).optional().default(""),
  targetAudience: z.string().trim().max(1000).optional().default(""),
  contentGoals: z.string().trim().max(1000).optional().default(""),
  defaultLanguage: z.enum(["vi", "en", "bilingual"]).optional().default("vi"),
  timezone: z.string().trim().min(1).max(80).optional().default("Asia/Ho_Chi_Minh"),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    return NextResponse.json({
      activeWorkspaceId: ctx.workspace.id,
      workspaces: ctx.accessibleWorkspaces,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      { error: "Không thể tải danh sách Workspace." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAdmin();
    const body = await request.json();
    const parsed = createWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thông tin Page/Workspace mới chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(workspaces)
      .values({
        name: parsed.data.name,
        niche: parsed.data.niche,
        targetAudience: parsed.data.targetAudience,
        contentGoals: parsed.data.contentGoals,
        defaultLanguage: parsed.data.defaultLanguage,
        timezone: parsed.data.timezone,
        autoPublishEnabled: false,
        autoPublishDailyLimit: 3,
        autoPublishWindowStart: "08:00",
        autoPublishWindowEnd: "22:00",
        requireApprovalForAi: true,
      })
      .returning();

    // Automatically switch admin session to the newly created Page workspace
    await db
      .update(userSessions)
      .set({ activeWorkspaceId: created.id })
      .where(eq(userSessions.id, ctx.sessionId));

    await recordActivity({
      workspaceId: created.id,
      action: "workspace.created",
      entityType: "workspace",
      entityId: created.id,
      summary: `Admin @${ctx.user.username} tạo Page/Workspace mới "${created.name}".`,
    });

    return NextResponse.json({ workspace: created }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tạo Page/Workspace mới.",
      },
      { status: 500 }
    );
  }
}
