import { db } from "@/db";
import { activityLogs } from "@/db/schema";

export async function recordActivity(input: {
  workspaceId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  await db.insert(activityLogs).values({
    workspaceId: input.workspaceId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    summary: input.summary,
    metadata: input.metadata ?? {},
  });
}
