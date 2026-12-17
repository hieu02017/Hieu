import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { contentIdeas, contentPillars, contentPosts } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

const createPillarSchema = z.object({
  name: z.string().trim().min(2, "Tên Content Pillar tối thiểu 2 ký tự").max(100),
  description: z.string().trim().max(500).optional().default(""),
  targetRatioPct: z.number().int().min(5).max(100).default(25),
  colorToken: z
    .enum(["zinc", "emerald", "amber", "sky", "rose"])
    .optional()
    .default("zinc"),
  keywords: z.array(z.string().trim().min(1)).optional().default([]),
});

export async function GET() {
  try {
    const { workspace } = await requireAuth();
    const [pillars, ideas, posts] = await Promise.all([
      db
        .select()
        .from(contentPillars)
        .where(eq(contentPillars.workspaceId, workspace.id)),
      db
        .select({ id: contentIdeas.id, pillarId: contentIdeas.pillarId })
        .from(contentIdeas)
        .where(eq(contentIdeas.workspaceId, workspace.id)),
      db
        .select({ id: contentPosts.id, pillarId: contentPosts.pillarId })
        .from(contentPosts)
        .where(eq(contentPosts.workspaceId, workspace.id)),
    ]);

    const totalAssigned =
      ideas.filter((i) => i.pillarId).length +
      posts.filter((p) => p.pillarId).length;

    const enriched = pillars.map((pillar) => {
      const ideaCount = ideas.filter((i) => i.pillarId === pillar.id).length;
      const postCount = posts.filter((p) => p.pillarId === pillar.id).length;
      const actualPct =
        totalAssigned > 0
          ? Math.round(((ideaCount + postCount) / totalAssigned) * 100)
          : 0;
      return {
        ...pillar,
        ideaCount,
        postCount,
        actualPct,
      };
    });

    return NextResponse.json({
      pillars: enriched,
      totalTargetPct: pillars.reduce((a, b) => a + b.targetRatioPct, 0),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách Content Pillars.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createPillarSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu Content Pillar chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const [created] = await db
      .insert(contentPillars)
      .values({
        workspaceId: workspace.id,
        ...parsed.data,
      })
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "pillar.created",
      entityType: "content_pillar",
      entityId: created.id,
      summary: `Tạo Content Pillar "${created.name}" (mục tiêu ${created.targetRatioPct}%).`,
    });

    return NextResponse.json({ pillar: created }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tạo Content Pillar.",
      },
      { status: 500 }
    );
  }
}
