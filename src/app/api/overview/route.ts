import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activityLogs,
  brandVoices,
  contentIdeas,
  contentPillars,
  contentPosts,
  integrationCredentials,
  threadsAccounts,
} from "@/db/schema";
import { authErrorResponse, requireAuth } from "@/lib/auth";

export async function GET() {
  try {
    const ctx = await requireAuth();
    const workspace = ctx.workspace;

    const [
      postStatusRows,
      ideaCountRows,
      voiceCountRows,
      pillarCountRows,
      accountRows,
      allIntegrationRows,
      recentLogs,
    ] = await Promise.all([
      db
        .select({
          status: contentPosts.status,
          count: sql<number>`count(*)::int`,
        })
        .from(contentPosts)
        .where(eq(contentPosts.workspaceId, workspace.id))
        .groupBy(contentPosts.status),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(contentIdeas)
        .where(eq(contentIdeas.workspaceId, workspace.id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(brandVoices)
        .where(eq(brandVoices.workspaceId, workspace.id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(contentPillars)
        .where(eq(contentPillars.workspaceId, workspace.id)),
      db
        .select({
          id: threadsAccounts.id,
          username: threadsAccounts.username,
          displayName: threadsAccounts.displayName,
          status: threadsAccounts.status,
          tokenExpiresAt: threadsAccounts.tokenExpiresAt,
        })
        .from(threadsAccounts)
        .where(eq(threadsAccounts.workspaceId, workspace.id)),
      db
        .select({
          workspaceId: integrationCredentials.workspaceId,
          provider: integrationCredentials.provider,
          status: integrationCredentials.status,
          defaultModel: integrationCredentials.defaultModel,
          isActive: integrationCredentials.isActive,
          keyHint: integrationCredentials.keyHint,
          lastVerifiedAt: integrationCredentials.lastVerifiedAt,
        })
        .from(integrationCredentials),
      db
        .select()
        .from(activityLogs)
        .where(eq(activityLogs.workspaceId, workspace.id))
        .orderBy(desc(activityLogs.createdAt))
        .limit(12),
    ]);

    const postCounts: Record<string, number> = {
      draft: 0,
      pending_approval: 0,
      approved: 0,
      rejected: 0,
      scheduled: 0,
      publishing: 0,
      published: 0,
      failed: 0,
    };

    for (const row of postStatusRows) {
      postCounts[row.status] = row.count;
    }

    const totalPosts = Object.values(postCounts).reduce((a, b) => a + b, 0);

    // Prefer active workspace's AI provider, fallback to shared Admin key
    const activeAiProvider =
      allIntegrationRows.find(
        (i) =>
          i.workspaceId === workspace.id &&
          i.provider !== "meta_threads" &&
          i.isActive
      ) ??
      allIntegrationRows.find(
        (i) => i.provider !== "meta_threads" && i.isActive
      ) ??
      null;

    const metaAppConfig =
      allIntegrationRows.find(
        (i) =>
          i.workspaceId === workspace.id && i.provider === "meta_threads"
      ) ??
      allIntegrationRows.find((i) => i.provider === "meta_threads") ??
      null;

    return NextResponse.json({
      user: ctx.user,
      isAdmin: ctx.isAdmin,
      canPublish: ctx.canPublish,
      workspace,
      metrics: {
        totalIdeas: ideaCountRows[0]?.count ?? 0,
        totalPosts,
        totalBrandVoices: voiceCountRows[0]?.count ?? 0,
        totalPillars: pillarCountRows[0]?.count ?? 0,
        postCounts,
      },
      readiness: {
        workspaceProfileCompleted: Boolean(
          workspace.niche.trim() && workspace.targetAudience.trim()
        ),
        aiProviderConfigured: Boolean(activeAiProvider),
        aiProviderVerified: activeAiProvider?.status === "verified",
        activeAiProvider: activeAiProvider
          ? {
              provider: activeAiProvider.provider,
              model: activeAiProvider.defaultModel,
              status: activeAiProvider.status,
              keyHint: ctx.isAdmin ? activeAiProvider.keyHint : "••••••••",
            }
          : null,
        metaAppConfigured: Boolean(metaAppConfig),
        connectedThreadsAccounts: accountRows,
      },
      recentActivity: recentLogs,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải dữ liệu tổng quan.",
      },
      { status: 500 }
    );
  }
}
