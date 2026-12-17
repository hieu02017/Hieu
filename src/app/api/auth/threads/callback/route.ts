import { NextRequest, NextResponse } from "next/server";
import { db, getOrCreateDefaultWorkspace } from "@/db";
import { threadsAccounts } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import {
  exchangeCodeForLongLivedToken,
  fetchThreadsProfile,
  getMetaAppCredentials,
  REQUIRED_THREADS_SCOPES,
} from "@/lib/threads/client";
import { recordActivity } from "@/lib/activity";

export async function GET(request: NextRequest) {
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000";
  const settingsUrl = `${appUrl}/settings`;

  const errorParam = request.nextUrl.searchParams.get("error");
  const errorDesc = request.nextUrl.searchParams.get("error_description");
  if (errorParam) {
    return NextResponse.redirect(
      `${settingsUrl}?threads_error=${encodeURIComponent(errorDesc || errorParam)}#meta-threads`
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  const returnedState = request.nextUrl.searchParams.get("state");
  const cookieRaw = request.cookies.get("threads_oauth_state")?.value ?? "";
  const [cookieState, cookieWorkspaceId] = cookieRaw.split(":");

  if (!code || !returnedState || !cookieState || returnedState !== cookieState) {
    return NextResponse.redirect(
      `${settingsUrl}?threads_error=${encodeURIComponent("Phiên OAuth không hợp lệ hoặc state CSRF không khớp.")}#meta-threads`
    );
  }

  try {
    const workspaceId =
      cookieWorkspaceId || (await getOrCreateDefaultWorkspace()).id;
    const config = await getMetaAppCredentials(workspaceId);
    const tokenInfo = await exchangeCodeForLongLivedToken(config, code);
    const profile = await fetchThreadsProfile(tokenInfo.accessToken);

    const expiresAt = tokenInfo.expiresInSeconds
      ? new Date(Date.now() + tokenInfo.expiresInSeconds * 1000)
      : null;

    const encryptedToken = encryptSecret(tokenInfo.accessToken);

    const [saved] = await db
      .insert(threadsAccounts)
      .values({
        workspaceId,
        threadsUserId: profile.id || tokenInfo.threadsUserId,
        username: profile.username,
        displayName: profile.name ?? profile.username,
        avatarUrl: profile.threads_profile_picture_url ?? null,
        accessTokenEncrypted: encryptedToken,
        tokenExpiresAt: expiresAt,
        scopes: REQUIRED_THREADS_SCOPES,
        status: "connected",
        lastSyncedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [threadsAccounts.workspaceId, threadsAccounts.threadsUserId],
        set: {
          username: profile.username,
          displayName: profile.name ?? profile.username,
          avatarUrl: profile.threads_profile_picture_url ?? null,
          accessTokenEncrypted: encryptedToken,
          tokenExpiresAt: expiresAt,
          scopes: REQUIRED_THREADS_SCOPES,
          status: "connected",
          lastSyncedAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning({ id: threadsAccounts.id, username: threadsAccounts.username });

    await recordActivity({
      workspaceId,
      action: "threads.account_connected",
      entityType: "threads_account",
      entityId: saved.id,
      summary: `Đã kết nối tài khoản Meta Threads @${saved.username} vào Page hiện tại qua OAuth 2.0 chính thức.`,
    });

    const response = NextResponse.redirect(
      `${settingsUrl}?threads_connected=${encodeURIComponent(saved.username)}#meta-threads`
    );
    response.cookies.delete("threads_oauth_state");
    return response;
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Không thể hoàn tất kết nối Meta Threads OAuth.";
    return NextResponse.redirect(
      `${settingsUrl}?threads_error=${encodeURIComponent(msg)}#meta-threads`
    );
  }
}
