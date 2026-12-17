import { NextResponse } from "next/server";
import { authErrorResponse, getAuthContext, hasAnyUsers } from "@/lib/auth";

export async function GET() {
  try {
    const initialized = await hasAnyUsers();
    if (!initialized) {
      return NextResponse.json({
        initialized: false,
        user: null,
        activeWorkspace: null,
        workspaces: [],
        canPublish: false,
      });
    }

    const ctx = await getAuthContext();
    if (!ctx) {
      return NextResponse.json({
        initialized: true,
        user: null,
        activeWorkspace: null,
        workspaces: [],
        canPublish: false,
      });
    }

    return NextResponse.json({
      initialized: true,
      user: ctx.user,
      isAdmin: ctx.isAdmin,
      canPublish: ctx.canPublish,
      activeWorkspace: ctx.workspace,
      workspaces: ctx.accessibleWorkspaces.map((w) => ({
        id: w.id,
        name: w.name,
        niche: w.niche,
        canPublish: w.canPublish,
      })),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể kiểm tra phiên đăng nhập.",
      },
      { status: 500 }
    );
  }
}
