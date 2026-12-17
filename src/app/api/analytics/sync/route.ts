import { NextResponse } from "next/server";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import {
  contentPosts,
  postAnalyticsSnapshots,
  threadsAccounts,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { fetchThreadsMediaInsights } from "@/lib/threads/client";
import { recordActivity } from "@/lib/activity";

export async function POST() {
  try {
    const { workspace } = await requireAuth();

    const accounts = await db
      .select()
      .from(threadsAccounts)
      .where(eq(threadsAccounts.workspaceId, workspace.id));

    if (accounts.length === 0) {
      return NextResponse.json(
        {
          error:
            "Chưa có tài khoản Meta Threads nào kết nối OAuth 2.0 để đồng bộ Insights API.",
        },
        { status: 412 }
      );
    }

    const publishedPosts = await db
      .select()
      .from(contentPosts)
      .where(
        and(
          eq(contentPosts.workspaceId, workspace.id),
          eq(contentPosts.status, "published"),
          isNotNull(contentPosts.threadsPostId)
        )
      );

    if (publishedPosts.length === 0) {
      return NextResponse.json({
        synced: 0,
        errors: [],
        message:
          "Chưa có bài viết nào đã xuất bản qua Threads API để đồng bộ chỉ số.",
      });
    }

    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const fallbackAccount = accounts[0];

    let synced = 0;
    const errors: Array<{ postId: string; error: string }> = [];

    for (const post of publishedPosts) {
      if (!post.threadsPostId) continue;
      const account =
        (post.threadsAccountId ? accountMap.get(post.threadsAccountId) : null) ??
        fallbackAccount;

      try {
        const token = decryptSecret(account.accessTokenEncrypted);
        const insights = await fetchThreadsMediaInsights(
          token,
          post.threadsPostId
        );

        await db.insert(postAnalyticsSnapshots).values({
          workspaceId: workspace.id,
          postId: post.id,
          views: insights.views,
          likes: insights.likes,
          replies: insights.replies,
          reposts: insights.reposts,
          quotes: insights.quotes,
          rawSource: insights.rawSource,
        });
        synced++;
      } catch (err) {
        errors.push({
          postId: post.id,
          error:
            err instanceof Error
              ? err.message
              : "Lỗi không xác định từ Insights API",
        });
      }
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "analytics.synced",
      entityType: "analytics",
      summary: `Đồng bộ Threads Insights API: ${synced}/${publishedPosts.length} bài thành công${errors.length > 0 ? `, ${errors.length} lỗi` : ""}.`,
    });

    return NextResponse.json({
      synced,
      totalPublished: publishedPosts.length,
      errors,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể đồng bộ Threads Insights.",
      },
      { status: 500 }
    );
  }
}
