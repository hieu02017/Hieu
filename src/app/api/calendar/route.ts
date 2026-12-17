import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { contentIdeas, contentPillars, contentPosts } from "@/db/schema";
import { computeTextSimilarityPct } from "@/lib/content/quality";

export async function GET(request: NextRequest) {
  try {
    const { workspace } = await requireAuth();
    const now = new Date();
    const year = Number(request.nextUrl.searchParams.get("year")) || now.getFullYear();
    const month =
      request.nextUrl.searchParams.get("month") !== null
        ? Number(request.nextUrl.searchParams.get("month"))
        : now.getMonth();

    const [ideas, posts, pillars] = await Promise.all([
      db
        .select()
        .from(contentIdeas)
        .where(eq(contentIdeas.workspaceId, workspace.id))
        .orderBy(desc(contentIdeas.createdAt)),
      db
        .select()
        .from(contentPosts)
        .where(eq(contentPosts.workspaceId, workspace.id))
        .orderBy(desc(contentPosts.updatedAt)),
      db
        .select()
        .from(contentPillars)
        .where(eq(contentPillars.workspaceId, workspace.id)),
    ]);

    const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;

    const calendarItems: Array<{
      id: string;
      kind: "idea" | "post";
      title: string;
      date: string;
      time: string | null;
      status: string;
      category: string | null;
      pillarId: string | null;
      platform: "threads" | "facebook" | "instagram" | "tiktok";
      contentFormat: string;
    }> = [];

    for (const idea of ideas) {
      if (idea.scheduledDate && idea.scheduledDate.startsWith(monthPrefix)) {
        calendarItems.push({
          id: idea.id,
          kind: "idea",
          title: idea.title,
          date: idea.scheduledDate,
          time: null,
          status: idea.status,
          category: idea.category,
          pillarId: idea.pillarId,
          platform: "threads",
          contentFormat: idea.format,
        });
      }
    }

    for (const post of posts) {
      const targetTs = post.scheduledAt ?? post.publishedAt;
      if (!targetTs) continue;
      const iso = targetTs.toISOString();
      const dateStr = iso.slice(0, 10);
      if (dateStr.startsWith(monthPrefix)) {
        calendarItems.push({
          id: post.id,
          kind: "post",
          title: post.title,
          date: dateStr,
          time: iso.slice(11, 16),
          status: post.status,
          category: post.category,
          pillarId: post.pillarId,
          platform: post.platform || "threads",
          contentFormat: post.contentFormat || "post",
        });
      }
    }

    // Detect duplicate / overlapping topics across recent titles
    const topicPairs: Array<{
      itemA: string;
      itemB: string;
      similarityPct: number;
    }> = [];
    const recentTitles = [
      ...ideas.slice(0, 30).map((i) => ({ title: i.title, text: `${i.title} ${i.angle}` })),
      ...posts.slice(0, 30).map((p) => ({ title: p.title, text: p.title })),
    ];

    for (let i = 0; i < recentTitles.length; i++) {
      for (let j = i + 1; j < recentTitles.length; j++) {
        const sim = computeTextSimilarityPct(
          recentTitles[i].text,
          recentTitles[j].text
        );
        if (sim >= 50) {
          topicPairs.push({
            itemA: recentTitles[i].title,
            itemB: recentTitles[j].title,
            similarityPct: sim,
          });
        }
      }
    }

    const totalAssigned =
      ideas.filter((i) => i.pillarId).length +
      posts.filter((p) => p.pillarId).length;

    const pillarStats = pillars.map((p) => {
      const count =
        ideas.filter((i) => i.pillarId === p.id).length +
        posts.filter((x) => x.pillarId === p.id).length;
      return {
        ...p,
        count,
        actualPct:
          totalAssigned > 0 ? Math.round((count / totalAssigned) * 100) : 0,
      };
    });

    const recommendedWeeklyFreq = Math.max(
      3,
      Math.min(14, workspace.autoPublishDailyLimit * 5)
    );

    return NextResponse.json({
      year,
      month,
      timezone: workspace.timezone,
      items: calendarItems,
      pillars: pillarStats,
      duplicateAlerts: topicPairs.slice(0, 5),
      strategySummary: {
        recommendedWeeklyFreq,
        scheduledThisMonth: calendarItems.length,
        totalCoveredTopics: ideas.length + posts.length,
      },
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải lịch nội dung.",
      },
      { status: 500 }
    );
  }
}
