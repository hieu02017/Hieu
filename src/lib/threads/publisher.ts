import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  contentPosts,
  postSegments,
  socialAccounts,
  threadsAccounts,
} from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { publishThreadsSequence } from "./client";
import {
  publishFacebookPagePost,
  publishInstagramPost,
  publishTikTokPost,
} from "@/lib/social/client";
import { recordActivity } from "@/lib/activity";

export async function executePublishPost(
  workspaceId: string,
  postId: string,
  options?: {
    threadsAccountId?: string | null;
    socialAccountId?: string | null;
    trigger?: "manual" | "scheduler";
  }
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

  const segments = await db
    .select()
    .from(postSegments)
    .where(eq(postSegments.postId, post.id))
    .orderBy(asc(postSegments.orderIndex));

  if (segments.length === 0) {
    throw new Error("Bài viết không có nội dung để xuất bản.");
  }

  const platform = post.platform || "threads";

  // Branch 1: Official Meta Threads API
  if (platform === "threads") {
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
          externalPostId: result.rootPostId,
          externalPermalink: result.permalink,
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
        summary: `Đã xuất bản thành công lên Threads @${account.username}: "${post.title}"${result.permalink ? ` (${result.permalink})` : ""}.`,
        metadata: {
          platform: "threads",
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
        summary: `Xuất bản thất bại bài Threads "${post.title}": ${reason}`,
        metadata: {
          platform: "threads",
          trigger: options?.trigger ?? "manual",
          error: reason,
        },
      });
      throw err;
    }
  }

  // Branch 2: Facebook Page / Instagram Business / TikTok official APIs
  const targetSocialId = options?.socialAccountId ?? post.socialAccountId;
  const socialRows = targetSocialId
    ? await db
        .select()
        .from(socialAccounts)
        .where(
          and(
            eq(socialAccounts.id, targetSocialId),
            eq(socialAccounts.workspaceId, workspaceId),
            eq(socialAccounts.platform, platform)
          )
        )
        .limit(1)
    : await db
        .select()
        .from(socialAccounts)
        .where(
          and(
            eq(socialAccounts.workspaceId, workspaceId),
            eq(socialAccounts.platform, platform)
          )
        )
        .limit(1);

  const socialAcc = socialRows[0];
  if (!socialAcc || !socialAcc.accessTokenEncrypted) {
    throw new Error(
      `Chưa cấu hình API Token chính thức cho ${platform.toUpperCase()} ở Page này. Hãy vào Settings → Kênh Facebook / Instagram / TikTok để gắn Token, HOẶC bấm "Đánh dấu đã đăng" sau khi đăng thủ công.`
    );
  }

  await db
    .update(contentPosts)
    .set({
      status: "publishing",
      socialAccountId: socialAcc.id,
      failureReason: null,
      updatedAt: new Date(),
    })
    .where(eq(contentPosts.id, post.id));

  try {
    const accessToken = decryptSecret(socialAcc.accessTokenEncrypted);
    const combinedText = segments.map((s) => s.body).join("\n\n");
    const firstMediaSeg =
      segments.find((s) => s.mediaType !== "none" && s.mediaUrl) ?? segments[0];

    const publishInput = {
      text: combinedText,
      mediaType: firstMediaSeg?.mediaType ?? ("none" as const),
      mediaUrl: firstMediaSeg?.mediaUrl ?? null,
      contentFormat: post.contentFormat,
    };

    const result =
      platform === "facebook"
        ? await publishFacebookPagePost(
            socialAcc.externalAccountId,
            accessToken,
            publishInput
          )
        : platform === "instagram"
          ? await publishInstagramPost(
              socialAcc.externalAccountId,
              accessToken,
              publishInput
            )
          : await publishTikTokPost(accessToken, publishInput);

    const [publishedPost] = await db
      .update(contentPosts)
      .set({
        status: "published",
        publishedAt: new Date(),
        externalPostId: result.externalPostId,
        externalPermalink: result.permalink,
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
      summary: `Đã xuất bản lên ${platform.toUpperCase()} (${socialAcc.accountName}): "${post.title}"${result.permalink ? ` (${result.permalink})` : ""}.`,
      metadata: {
        platform,
        trigger: options?.trigger ?? "manual",
        externalPostId: result.externalPostId,
        permalink: result.permalink,
      },
    });

    return publishedPost;
  } catch (err) {
    const reason =
      err instanceof Error
        ? err.message
        : `Lỗi không xác định từ ${platform.toUpperCase()} API.`;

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
      summary: `Xuất bản thất bại bài ${platform.toUpperCase()} "${post.title}": ${reason}`,
      metadata: {
        platform,
        trigger: options?.trigger ?? "manual",
        error: reason,
      },
    });

    throw err;
  }
}
