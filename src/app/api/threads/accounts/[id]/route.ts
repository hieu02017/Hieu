import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { threadsAccounts } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { workspace } = await requireAdmin();

    const [deleted] = await db
      .delete(threadsAccounts)
      .where(
        and(
          eq(threadsAccounts.id, id),
          eq(threadsAccounts.workspaceId, workspace.id)
        )
      )
      .returning({ id: threadsAccounts.id, username: threadsAccounts.username });

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản Threads." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "threads.account_disconnected",
      entityType: "threads_account",
      entityId: deleted.id,
      summary: `Đã ngắt kết nối tài khoản Meta Threads @${deleted.username}.`,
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
            : "Không thể ngắt kết nối tài khoản Threads.",
      },
      { status: 500 }
    );
  }
}
