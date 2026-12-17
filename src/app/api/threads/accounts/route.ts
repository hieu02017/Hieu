import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { threadsAccounts } from "@/db/schema";

export async function GET() {
  try {
    const { workspace } = await requireAuth();
    const accounts = await db
      .select({
        id: threadsAccounts.id,
        threadsUserId: threadsAccounts.threadsUserId,
        username: threadsAccounts.username,
        displayName: threadsAccounts.displayName,
        avatarUrl: threadsAccounts.avatarUrl,
        tokenExpiresAt: threadsAccounts.tokenExpiresAt,
        scopes: threadsAccounts.scopes,
        status: threadsAccounts.status,
        lastSyncedAt: threadsAccounts.lastSyncedAt,
        createdAt: threadsAccounts.createdAt,
      })
      .from(threadsAccounts)
      .where(eq(threadsAccounts.workspaceId, workspace.id));

    return NextResponse.json({ accounts });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách tài khoản Threads.",
      },
      { status: 500 }
    );
  }
}
