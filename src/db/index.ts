import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://threadsflow:threadsflow_dev_pwd@localhost:5432/threadsflow";

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
};

const isLocalDb =
  connectionString.includes("localhost") ||
  connectionString.includes("127.0.0.1");

export const pool =
  globalForDb.pgPool ??
  new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.pgPool = pool;
}

export const db = drizzle(pool, { schema });

export async function getOrCreateDefaultWorkspace() {
  const existing = await db.select().from(schema.workspaces).limit(1);
  if (existing.length > 0) {
    return existing[0];
  }

  const [created] = await db
    .insert(schema.workspaces)
    .values({
      name: "ThreadsFlow Studio",
      niche: "",
      targetAudience: "",
      contentGoals: "",
      defaultLanguage: "vi",
      timezone: "Asia/Ho_Chi_Minh",
      autoPublishEnabled: false,
      autoPublishDailyLimit: 3,
      autoPublishWindowStart: "08:00",
      autoPublishWindowEnd: "22:00",
      requireApprovalForAi: true,
    })
    .returning();

  await db.insert(schema.activityLogs).values({
    workspaceId: created.id,
    action: "workspace.initialized",
    entityType: "workspace",
    entityId: created.id,
    summary: "Khởi tạo workspace mặc định trong PostgreSQL.",
    metadata: { phase: 1 },
  });

  return created;
}
