import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { contentPosts, publishJobs, workspaces } from "@/db/schema";
import { executePublishPost } from "@/lib/threads/publisher";
import { recordActivity } from "@/lib/activity";

function isWithinTimeWindow(
  now: Date,
  timezone: string,
  windowStart: string,
  windowEnd: string
): boolean {
  try {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone || "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
    return formatted >= windowStart && formatted <= windowEnd;
  } catch {
    return true;
  }
}

export interface SchedulerRunSummary {
  checkedAt: string;
  dueJobs: number;
  executed: number;
  succeeded: number;
  failed: number;
  skippedGuardrail: number;
  details: Array<{
    jobId: string;
    postId: string;
    outcome: "completed" | "failed" | "requeued" | "skipped";
    message: string;
  }>;
}

export async function processDuePublishJobs(): Promise<SchedulerRunSummary> {
  const now = new Date();
  const due = await db
    .select()
    .from(publishJobs)
    .where(and(eq(publishJobs.status, "queued"), lte(publishJobs.runAt, now)))
    .orderBy(asc(publishJobs.runAt))
    .limit(10);

  const summary: SchedulerRunSummary = {
    checkedAt: now.toISOString(),
    dueJobs: due.length,
    executed: 0,
    succeeded: 0,
    failed: 0,
    skippedGuardrail: 0,
    details: [],
  };

  for (const job of due) {
    const [ws] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, job.workspaceId))
      .limit(1);

    if (!ws) continue;

    // Enforce Auto-Publish guardrails strictly
    if (!ws.autoPublishEnabled) {
      summary.skippedGuardrail++;
      summary.details.push({
        jobId: job.id,
        postId: job.postId,
        outcome: "skipped",
        message: "Auto-Publish đang TẮT trong Settings.",
      });
      continue;
    }

    if (
      !isWithinTimeWindow(
        now,
        ws.timezone,
        ws.autoPublishWindowStart,
        ws.autoPublishWindowEnd
      )
    ) {
      summary.skippedGuardrail++;
      summary.details.push({
        jobId: job.id,
        postId: job.postId,
        outcome: "skipped",
        message: `Ngoài khung giờ cho phép (${ws.autoPublishWindowStart}–${ws.autoPublishWindowEnd} ${ws.timezone}).`,
      });
      continue;
    }

    // Daily publish cap check
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const publishedTodayRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(contentPosts)
      .where(
        and(
          eq(contentPosts.workspaceId, ws.id),
          eq(contentPosts.status, "published"),
          gte(contentPosts.publishedAt, startOfDay)
        )
      );
    const publishedToday = publishedTodayRows[0]?.count ?? 0;
    if (publishedToday >= ws.autoPublishDailyLimit) {
      summary.skippedGuardrail++;
      summary.details.push({
        jobId: job.id,
        postId: job.postId,
        outcome: "skipped",
        message: `Đã đạt giới hạn ${ws.autoPublishDailyLimit} bài/ngày.`,
      });
      continue;
    }

    // Lock job atomically
    const [locked] = await db
      .update(publishJobs)
      .set({
        status: "running",
        lockedAt: new Date(),
        attempts: job.attempts + 1,
        updatedAt: new Date(),
      })
      .where(and(eq(publishJobs.id, job.id), eq(publishJobs.status, "queued")))
      .returning();

    if (!locked) continue;
    summary.executed++;

    try {
      await executePublishPost(ws.id, job.postId, { trigger: "scheduler" });
      await db
        .update(publishJobs)
        .set({
          status: "completed",
          completedAt: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(publishJobs.id, job.id));

      summary.succeeded++;
      summary.details.push({
        jobId: job.id,
        postId: job.postId,
        outcome: "completed",
        message: "Xuất bản tự động thành công.",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Scheduler publish failed";
      const canRetry =
        locked.attempts < locked.maxAttempts &&
        !msg.includes("Chưa có tài khoản");

      if (canRetry) {
        const nextRun = new Date(Date.now() + locked.attempts * 5 * 60_000);
        await db
          .update(publishJobs)
          .set({
            status: "queued",
            runAt: nextRun,
            lastError: msg,
            lockedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(publishJobs.id, job.id));
        summary.details.push({
          jobId: job.id,
          postId: job.postId,
          outcome: "requeued",
          message: `Thử lại lần ${locked.attempts}/${locked.maxAttempts} sau lỗi: ${msg}`,
        });
      } else {
        await db
          .update(publishJobs)
          .set({
            status: "failed",
            lastError: msg,
            updatedAt: new Date(),
          })
          .where(eq(publishJobs.id, job.id));

        await recordActivity({
          workspaceId: ws.id,
          action: "scheduler.job_failed",
          entityType: "publish_job",
          entityId: job.id,
          summary: `Job đăng tự động thất bại: ${msg}`,
        });

        summary.failed++;
        summary.details.push({
          jobId: job.id,
          postId: job.postId,
          outcome: "failed",
          message: msg,
        });
      }
    }
  }

  return summary;
}
