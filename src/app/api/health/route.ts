import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  integrationCredentials,
  threadsAccounts,
} from "@/db/schema";
import { isEncryptionConfigured } from "@/lib/crypto";
import { getAuthContext } from "@/lib/auth";
import { eq } from "drizzle-orm";

const REQUIRED_TABLES = [
  "workspaces",
  "integration_credentials",
  "threads_accounts",
  "brand_voices",
  "content_pillars",
  "content_ideas",
  "content_posts",
  "post_segments",
  "publish_jobs",
  "post_analytics_snapshots",
  "activity_logs",
  "users",
  "workspace_members",
  "user_sessions",
  "social_accounts",
  "page_task_templates",
  "daily_attendance",
  "daily_task_logs",
];

export async function GET() {
  const startedAt = Date.now();
  let dbConnected = false;
  let dbLatencyMs = 0;
  let existingTables: string[] = [];
  let dbError: string | null = null;
  let aiConfigured = false;
  let aiVerified = false;
  let metaAppConfigured = false;
  let threadsAccountsCount = 0;

  try {
    const t0 = Date.now();
    await db.execute(sql`SELECT 1`);
    dbLatencyMs = Date.now() - t0;
    dbConnected = true;

    const tableRows = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
    `);
    existingTables = (tableRows.rows as { table_name: string }[]).map(
      (r) => r.table_name
    );

    const authCtx = await getAuthContext().catch(() => null);

    // Check shared / active AI & Meta configs
    const creds = await db
      .select({
        provider: integrationCredentials.provider,
        status: integrationCredentials.status,
        isActive: integrationCredentials.isActive,
      })
      .from(integrationCredentials);

    aiConfigured = creds.some(
      (c) => c.provider !== "meta_threads" && c.isActive
    );
    aiVerified = creds.some(
      (c) =>
        c.provider !== "meta_threads" &&
        c.isActive &&
        c.status === "verified"
    );
    metaAppConfigured = creds.some((c) => c.provider === "meta_threads");

    const accounts = authCtx
      ? await db
          .select({ id: threadsAccounts.id })
          .from(threadsAccounts)
          .where(eq(threadsAccounts.workspaceId, authCtx.workspace.id))
      : await db.select({ id: threadsAccounts.id }).from(threadsAccounts);
    threadsAccountsCount = accounts.length;
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Database connection failed";
  }

  const missingTables = REQUIRED_TABLES.filter(
    (t) => !existingTables.includes(t)
  );
  const encryptionReady = isEncryptionConfigured();

  const overallStatus =
    dbConnected && missingTables.length === 0 && encryptionReady
      ? "healthy"
      : "degraded";

  return NextResponse.json(
    {
      status: overallStatus,
      checkedAt: new Date().toISOString(),
      totalLatencyMs: Date.now() - startedAt,
      services: {
        database: {
          connected: dbConnected,
          latencyMs: dbLatencyMs,
          tablesReady: existingTables.filter((t) =>
            REQUIRED_TABLES.includes(t)
          ).length,
          tablesExpected: REQUIRED_TABLES.length,
          missingTables,
          error: dbError,
        },
        encryption: {
          configured: encryptionReady,
          algorithm: "AES-256-GCM",
        },
        aiProvider: {
          configured: aiConfigured,
          verified: aiVerified,
        },
        metaThreads: {
          appConfigured: metaAppConfigured,
          connectedAccounts: threadsAccountsCount,
        },
      },
    },
    { status: dbConnected ? 200 : 503 }
  );
}
