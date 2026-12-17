import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { publishJobs } from "@/db/schema";
import { processDuePublishJobs } from "@/lib/scheduler/worker";

export const maxDuration = 60;

export async function GET() {
  try {
    const { workspace } = await requireAuth();
    const jobs = await db
      .select()
      .from(publishJobs)
      .where(eq(publishJobs.workspaceId, workspace.id))
      .orderBy(desc(publishJobs.createdAt))
      .limit(30);

    return NextResponse.json({
      autoPublishEnabled: workspace.autoPublishEnabled,
      dailyLimit: workspace.autoPublishDailyLimit,
      window: `${workspace.autoPublishWindowStart}–${workspace.autoPublishWindowEnd}`,
      timezone: workspace.timezone,
      jobs,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải hàng đợi scheduler.",
      },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    const summary = await processDuePublishJobs();
    return NextResponse.json(summary);
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Lỗi khi chạy Background Scheduler.",
      },
      { status: 500 }
    );
  }
}
