import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { contentIdeas, contentPillars } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

const createIdeaSchema = z.object({
  title: z.string().trim().min(3, "Tiêu đề tối thiểu 3 ký tự").max(220),
  category: z.enum([
    "viral",
    "educational",
    "personal_branding",
    "engagement",
    "storytelling",
    "controversial",
    "trend",
  ]),
  insight: z.string().trim().min(3, "Vui lòng nhập insight cốt lõi").max(1200),
  targetAudience: z.string().trim().min(2, "Vui lòng nhập đối tượng độc giả").max(500),
  angle: z.string().trim().min(3, "Vui lòng nhập góc khai thác").max(800),
  suggestedHook: z.string().trim().min(3, "Vui lòng nhập câu hook đề xuất").max(500),
  goal: z.string().trim().min(2, "Vui lòng nhập mục tiêu bài viết").max(400),
  format: z.enum(["short_post", "long_post", "thread_chain"]).default("short_post"),
  pillarId: z.string().uuid().nullable().optional(),
  scheduledDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  scoreNovelty: z.number().int().min(0).max(100).optional().default(75),
  scoreEngagement: z.number().int().min(0).max(100).optional().default(75),
  scoreBrandFit: z.number().int().min(0).max(100).optional().default(80),
  scoreShareability: z.number().int().min(0).max(100).optional().default(70),
  sourceContext: z.string().max(1000).nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const { workspace } = await requireAuth();
    const category = request.nextUrl.searchParams.get("category");
    const status = request.nextUrl.searchParams.get("status");
    const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";

    const conditions = [eq(contentIdeas.workspaceId, workspace.id)];
    const validCategories = [
      "viral",
      "educational",
      "personal_branding",
      "engagement",
      "storytelling",
      "controversial",
      "trend",
    ] as const;
    const validStatuses = [
      "new",
      "saved",
      "scheduled",
      "converted",
      "archived",
    ] as const;

    if (
      category &&
      category !== "all" &&
      validCategories.includes(category as (typeof validCategories)[number])
    ) {
      conditions.push(
        eq(
          contentIdeas.category,
          category as (typeof validCategories)[number]
        )
      );
    }

    if (
      status &&
      status !== "all" &&
      validStatuses.includes(status as (typeof validStatuses)[number])
    ) {
      conditions.push(
        eq(contentIdeas.status, status as (typeof validStatuses)[number])
      );
    }

    const [ideas, pillars] = await Promise.all([
      db
        .select()
        .from(contentIdeas)
        .where(and(...conditions))
        .orderBy(desc(contentIdeas.createdAt))
        .limit(100),
      db
        .select()
        .from(contentPillars)
        .where(eq(contentPillars.workspaceId, workspace.id)),
    ]);

    const filtered = q
      ? ideas.filter(
          (i) =>
            i.title.toLowerCase().includes(q) ||
            i.insight.toLowerCase().includes(q) ||
            i.suggestedHook.toLowerCase().includes(q) ||
            i.angle.toLowerCase().includes(q)
        )
      : ideas;

    return NextResponse.json({
      ideas: filtered,
      pillars,
      workspace: {
        niche: workspace.niche,
        targetAudience: workspace.targetAudience,
        contentGoals: workspace.contentGoals,
        defaultLanguage: workspace.defaultLanguage,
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
            : "Không thể tải danh sách ý tưởng.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createIdeaSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu ý tưởng chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const data = parsed.data;
    const scoreOverall = Math.round(
      (data.scoreNovelty +
        data.scoreEngagement +
        data.scoreBrandFit +
        data.scoreShareability) /
        4
    );

    const [created] = await db
      .insert(contentIdeas)
      .values({
        workspaceId: workspace.id,
        pillarId: data.pillarId ?? null,
        title: data.title,
        category: data.category,
        insight: data.insight,
        targetAudience: data.targetAudience,
        angle: data.angle,
        suggestedHook: data.suggestedHook,
        goal: data.goal,
        format: data.format,
        scoreNovelty: data.scoreNovelty,
        scoreEngagement: data.scoreEngagement,
        scoreBrandFit: data.scoreBrandFit,
        scoreShareability: data.scoreShareability,
        scoreOverall,
        scheduledDate: data.scheduledDate ?? null,
        status: data.scheduledDate ? "scheduled" : "saved",
        sourceContext: data.sourceContext ?? "manual",
      })
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "idea.created",
      entityType: "content_idea",
      entityId: created.id,
      summary: `Tạo ý tưởng mới: "${created.title}" (${created.category}).`,
      metadata: { category: created.category, format: created.format },
    });

    return NextResponse.json({ idea: created }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tạo ý tưởng mới.",
      },
      { status: 500 }
    );
  }
}
