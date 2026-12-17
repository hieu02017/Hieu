import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { workspace } = await requireAdmin();
    const { id } = await context.params;

    const [deleted] = await db
      .delete(socialAccounts)
      .where(
        and(
          eq(socialAccounts.id, id),
          eq(socialAccounts.workspaceId, workspace.id)
        )
      )
      .returning({
        id: socialAccounts.id,
        platform: socialAccounts.platform,
        accountName: socialAccounts.accountName,
      });

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản cần gỡ." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "social.account_removed",
      entityType: "social_account",
      entityId: deleted.id,
      summary: `Đã gỡ tài khoản ${deleted.platform.toUpperCase()} "${deleted.accountName}".`,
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
            : "Không thể gỡ tài khoản mạng xã hội.",
      },
      { status: 500 }
    );
  }
}
