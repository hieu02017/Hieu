import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { contentPosts, postSegments, threadsAccounts } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { publishThreadsSequence } from "./client";
import { recordActivity } from "@/lib/activity";

export async function executePublishPost(
  workspaceId: string,
  postId: string,
  options?: { threadsAccountId?: string | null; trigger?: "manual" | "scheduler" }
) {
  const [post] = await db
    .select()
    .from(contentPosts)
    .where(
      and(eq(contentPosts.id, postId), eq(contentPosts.workspaceId, workspaceId))
    )
    .limit(1);

  if (!post) {
    throw new Error("Không tìm thấy bài viết cần xuất bản.");
  }

  const allowedStates = ["approved", "scheduled", "failed"];
  const isStalePublishing =
    post.status === "publishing" &&
    Date.now() - new Date(post.updatedAt).getTime() > 20_000;

  if (!allowedStates.includes(post.status) && !isStalePublishing) {
    throw new Error(
      post.status === "publishing"
        ? "Bài viết vừa mới bắt đầu đăng (chưa quá 20 giây). Vui lòng chờ vài giây rồi tải lại."
        : `Bài viết đang ở trạng thái "${post.status}". Chỉ có thể xuất bản bài đã được duyệt (approved), đã lên lịch (scheduled) hoặc thử lại bài lỗi (failed).`
    );
  }

  const targetAccountId = options?.threadsAccountId ?? post.threadsAccountId;
  const accountRows = targetAccountId
    ? await db
        .select()
        .from(threadsAccounts)
        .where(
          and(
            eq(threadsAccounts.id, targetAccountId),
            eq(threadsAccounts.workspaceId, workspaceId)
          )
        )
        .limit(1)
    : await db
        .select()
        .from(threadsAccounts)
        .where(eq(threadsAccounts.workspaceId, workspaceId))
        .limit(1);

  const account = accountRows[0];
  if (!account) {
    throw new Error(
      "Chưa có tài khoản Meta Threads nào được kết nối qua OAuth 2.0. Vui lòng vào Settings → Meta Threads API để kết nối tài khoản trước khi đăng bài."
    );
  }

  const segments = await db
    .select()
    .from(postSegments)
    .where(eq(postSegments.postId, post.id))
    .orderBy(asc(postSegments.orderIndex));

  if (segments.length === 0) {
    throw new Error("Bài viết không có nội dung để xuất bản.");
  }

  // Mark as publishing
  await db
    .update(contentPosts)
    .set({
      status: "publishing",
      threadsAccountId: account.id,
      failureReason: null,
      updatedAt: new Date(),
    })
    .where(eq(contentPosts.id, post.id));

  try {
    const accessToken = decryptSecret(account.accessTokenEncrypted);
    const result = await publishThreadsSequence(
      accessToken,
      account.threadsUserId,
      segments.map((s) => ({
        id: s.id,
        body: s.body,
        mediaType: s.mediaType,
        mediaUrl: s.mediaUrl,
      }))
    );

    for (const outcome of result.outcomes) {
      await db
        .update(postSegments)
        .set({
          threadsContainerId: outcome.containerId,
          threadsMediaId: outcome.mediaId,
          updatedAt: new Date(),
        })
        .where(eq(postSegments.id, outcome.segmentId));
    }

    const [publishedPost] = await db
      .update(contentPosts)
      .set({
        status: "published",
        publishedAt: new Date(),
        threadsPostId: result.rootPostId,
        threadsPermalink: result.permalink,
        failureReason: null,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, post.id))
      .returning();

    await recordActivity({
      workspaceId,
      action: "post.published",
      entityType: "content_post",
      entityId: post.id,
      summary: `Đã xuất bản thành công lên @${account.username}: "${post.title}"${result.permalink ? ` (${result.permalink})` : ""}.`,
      metadata: {
        trigger: options?.trigger ?? "manual",
        threadsPostId: result.rootPostId,
        permalink: result.permalink,
      },
    });

    return publishedPost;
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : "Lỗi không xác định từ Threads API.";

    await db
      .update(contentPosts)
      .set({
        status: "failed",
        failureReason: reason,
        updatedAt: new Date(),
      })
      .where(eq(contentPosts.id, post.id));

    await recordActivity({
      workspaceId,
      action: "post.publish_failed",
      entityType: "content_post",
      entityId: post.id,
      summary: `Xuất bản thất bại bài "${post.title}": ${reason}`,
      metadata: {
        trigger: options?.trigger ?? "manual",
        error: reason,
      },
    });

    throw err;
  }
}
