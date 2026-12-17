import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userSessions } from "@/db/schema";
import { authErrorResponse, requireAuth } from "@/lib/auth";

const switchSchema = z.object({
  workspaceId: z.string().uuid("Workspace ID không hợp lệ"),
});

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const body = await request.json();
    const parsed = switchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Workspace ID không hợp lệ." },
        { status: 400 }
      );
    }

    const allowed = ctx.accessibleWorkspaces.find(
      (w) => w.id === parsed.data.workspaceId
    );
    if (!allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền truy cập vào Page/Workspace này." },
        { status: 403 }
      );
    }

    await db
      .update(userSessions)
      .set({ activeWorkspaceId: allowed.id })
      .where(eq(userSessions.id, ctx.sessionId));

    return NextResponse.json({
      activeWorkspace: allowed,
      canPublish: ctx.isAdmin || allowed.canPublish,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      { error: "Không thể chuyển đổi Workspace." },
      { status: 500 }
    );
  }
}
