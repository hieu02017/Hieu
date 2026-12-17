import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { authErrorResponse, requireAdmin } from "@/lib/auth";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;

    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(workspaces);
    if ((countRows[0]?.count ?? 0) <= 1) {
      return NextResponse.json(
        { error: "Không thể xóa Page/Workspace cuối cùng của hệ thống." },
        { status: 400 }
      );
    }

    const [deleted] = await db
      .delete(workspaces)
      .where(eq(workspaces.id, id))
      .returning({ id: workspaces.id, name: workspaces.name });

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy Page/Workspace." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, workspace: deleted });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể xóa Page/Workspace.",
      },
      { status: 500 }
    );
  }
}
