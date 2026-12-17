import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import {
  contentPosts,
  postAnalyticsSnapshots,
  threadsAccounts,
} from "@/db/schema";

function sumNullable(values: Array<number | null>): number | null {
  const numeric = values.filter((v): v is number => typeof v === "number");
  if (numeric.length === 0) return null;
  return numeric.reduce((a, b) => a + b, 0);
}

export async function GET() {
  try {
    const { workspace } = await requireAuth();

    const [allPosts, snapshots, accounts] = await Promise.all([
      db
        .select()
        .from(contentPosts)
        .where(eq(contentPosts.workspaceId, workspace.id))
        .orderBy(desc(contentPosts.publishedAt), desc(contentPosts.createdAt)),
      db
        .select()
        .from(postAnalyticsSnapshots)
        .where(eq(postAnalyticsSnapshots.workspaceId, workspace.id))
        .orderBy(desc(postAnalyticsSnapshots.fetchedAt)),
      db
        .select({ id: threadsAccounts.id, username: threadsAccounts.username })
        .from(threadsAccounts)
        .where(eq(threadsAccounts.workspaceId, workspace.id)),
    ]);

    const publishedPosts = allPosts.filter((p) => p.status === "published");

    // Latest snapshot per postId
    const latestByPost = new Map<string, (typeof snapshots)[number]>();
    for (const snap of snapshots) {
      if (!latestByPost.has(snap.postId)) {
        latestByPost.set(snap.postId, snap);
      }
    }

    const postPerformance = publishedPosts.map((post) => {
      const snap = latestByPost.get(post.id) ?? null;
      const interactions =
        snap &&
        (snap.likes !== null ||
          snap.replies !== null ||
          snap.reposts !== null ||
          snap.quotes !== null)
          ? (snap.likes ?? 0) +
            (snap.replies ?? 0) +
            (snap.reposts ?? 0) +
            (snap.quotes ?? 0)
          : null;
      const engagementRatePct =
        interactions !== null && snap?.views && snap.views > 0
          ? Number(((interactions / snap.views) * 100).toFixed(2))
          : null;

      return {
        id: post.id,
        title: post.title,
        category: post.category,
        postType: post.postType,
        publishedAt: post.publishedAt,
        threadsPermalink: post.threadsPermalink,
        metrics: {
          views: snap?.views ?? null,
          likes: snap?.likes ?? null,
          replies: snap?.replies ?? null,
          reposts: snap?.reposts ?? null,
          quotes: snap?.quotes ?? null,
          interactions,
          engagementRatePct,
          fetchedAt: snap?.fetchedAt ?? null,
        },
      };
    });

    const totals = {
      views: sumNullable(postPerformance.map((p) => p.metrics.views)),
      likes: sumNullable(postPerformance.map((p) => p.metrics.likes)),
      replies: sumNullable(postPerformance.map((p) => p.metrics.replies)),
      reposts: sumNullable(postPerformance.map((p) => p.metrics.reposts)),
      quotes: sumNullable(postPerformance.map((p) => p.metrics.quotes)),
    };

    // Category aggregation (real post count + real API metrics only)
    const catMap = new Map<
      string,
      {
        category: string;
        totalPosts: number;
        publishedCount: number;
        views: Array<number | null>;
        interactions: Array<number | null>;
      }
    >();

    for (const post of allPosts) {
      const key = post.category ?? "uncategorized";
      const entry = catMap.get(key) ?? {
        category: key,
        totalPosts: 0,
        publishedCount: 0,
        views: [],
        interactions: [],
      };
      entry.totalPosts++;
      if (post.status === "published") {
        entry.publishedCount++;
        const perf = postPerformance.find((p) => p.id === post.id);
        if (perf) {
          entry.views.push(perf.metrics.views);
          entry.interactions.push(perf.metrics.interactions);
        }
      }
      catMap.set(key, entry);
    }

    const byCategory = Array.from(catMap.values()).map((c) => {
      const totalViews = sumNullable(c.views);
      const totalInteractions = sumNullable(c.interactions);
      const engagementRatePct =
        totalViews && totalViews > 0 && totalInteractions !== null
          ? Number(((totalInteractions / totalViews) * 100).toFixed(2))
          : null;
      return {
        category: c.category,
        totalPosts: c.totalPosts,
        publishedCount: c.publishedCount,
        totalViews,
        totalInteractions,
        engagementRatePct,
      };
    });

    // Posting hour aggregation from real published timestamps
    const hourMap = new Map<
      number,
      { hour: number; count: number; interactions: Array<number | null> }
    >();
    for (const perf of postPerformance) {
      if (!perf.publishedAt) continue;
      const hour = new Date(perf.publishedAt).getHours();
      const entry = hourMap.get(hour) ?? { hour, count: 0, interactions: [] };
      entry.count++;
      entry.interactions.push(perf.metrics.interactions);
      hourMap.set(hour, entry);
    }

    const byHour = Array.from(hourMap.values())
      .sort((a, b) => a.hour - b.hour)
      .map((h) => {
        const numeric = h.interactions.filter(
          (v): v is number => typeof v === "number"
        );
        return {
          hour: h.hour,
          label: `${String(h.hour).padStart(2, "0")}:00`,
          postCount: h.count,
          avgInteractions:
            numeric.length > 0
              ? Math.round(numeric.reduce((a, b) => a + b, 0) / numeric.length)
              : null,
        };
      });

    return NextResponse.json({
      summary: {
        totalPostsCreated: allPosts.length,
        totalPublished: publishedPosts.length,
        syncedSnapshotsCount: latestByPost.size,
        connectedAccountsCount: accounts.length,
        lastSyncedAt: snapshots[0]?.fetchedAt ?? null,
      },
      totals,
      byCategory,
      byHour,
      postPerformance,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải dữ liệu phân tích.",
      },
      { status: 500 }
    );
  }
}
