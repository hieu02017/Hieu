import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { contentPosts, postSegments } from "@/db/schema";
import { analyzePostQuality } from "@/lib/content/quality";
import { recordActivity } from "@/lib/activity";

const segmentInputSchema = z.object({
  body: z.string().trim().min(1, "Nội dung phần bài không được trống"),
  mediaType: z.enum(["none", "image", "video"]).optional().default("none"),
  mediaUrl: z.string().trim().url().nullable().optional().or(z.literal("")),
});

const createPostSchema = z.object({
  title: z.string().trim().max(200).optional().default(""),
  platform: z
    .enum(["threads", "facebook", "instagram", "tiktok"])
    .optional()
    .default("threads"),
  contentFormat: z.string().trim().max(40).optional().default("post"),
  socialAccountId: z.string().uuid().nullable().optional(),
  ideaId: z.string().uuid().nullable().optional(),
  brandVoiceId: z.string().uuid().nullable().optional(),
  pillarId: z.string().uuid().nullable().optional(),
  category: z
    .enum([
      "viral",
      "educational",
      "personal_branding",
      "engagement",
      "storytelling",
      "controversial",
      "trend",
    ])
    .nullable()
    .optional(),
  status: z.enum(["draft", "pending_approval"]).optional().default("draft"),
  sourcePrompt: z.string().max(2000).nullable().optional(),
  createdByAi: z.boolean().optional().default(false),
  segments: z.array(segmentInputSchema).min(1, "Cần ít nhất 1 phần nội dung").max(20),
});

export async function loadPostsWithSegments(
  workspaceId: string,
  statusFilter?: string | null,
  platformFilter?: string | null
) {
  const validStatuses = [
    "draft",
    "pending_approval",
    "approved",
    "rejected",
    "scheduled",
    "publishing",
    "published",
    "failed",
  ] as const;

  const validPlatforms = ["threads", "facebook", "instagram", "tiktok"] as const;

  const conditions = [eq(contentPosts.workspaceId, workspaceId)];
  if (
    statusFilter &&
    statusFilter !== "all" &&
    validStatuses.includes(statusFilter as (typeof validStatuses)[number])
  ) {
    conditions.push(
      eq(
        contentPosts.status,
        statusFilter as (typeof validStatuses)[number]
      )
    );
  }

  if (
    platformFilter &&
    platformFilter !== "all" &&
    validPlatforms.includes(platformFilter as (typeof validPlatforms)[number])
  ) {
    conditions.push(
      eq(
        contentPosts.platform,
        platformFilter as (typeof validPlatforms)[number]
      )
    );
  }

  const posts = await db
    .select()
    .from(contentPosts)
    .where(and(...conditions))
    .orderBy(desc(contentPosts.updatedAt))
    .limit(120);

  if (posts.length === 0) return [];

  const postIds = posts.map((p) => p.id);
  const segs = await db
    .select()
    .from(postSegments)
    .where(inArray(postSegments.postId, postIds))
    .orderBy(asc(postSegments.orderIndex));

  const segMap = new Map<string, typeof segs>();
  for (const s of segs) {
    const arr = segMap.get(s.postId) ?? [];
    arr.push(s);
    segMap.set(s.postId, arr);
  }

  return posts.map((p) => ({
    ...p,
    segments: segMap.get(p.id) ?? [],
  }));
}

export async function GET(request: NextRequest) {
  try {
    const { workspace } = await requireAuth();
    const status = request.nextUrl.searchParams.get("status");
    const platform = request.nextUrl.searchParams.get("platform");
    const posts = await loadPostsWithSegments(workspace.id, status, platform);
    return NextResponse.json({ posts });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách bài viết.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu bài viết chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const data = parsed.data;
    const existing = await loadPostsWithSegments(workspace.id);
    const qualityChecks = analyzePostQuality(
      data.segments.map((s) => s.body),
      existing.map((p) => ({
        id: p.id,
        title: p.title,
        combinedBody: p.segments.map((s) => s.body).join("\n"),
      }))
    );

    const title =
      data.title ||
      data.segments[0].body.split("\n")[0].slice(0, 90) ||
      `Bài viết ${data.platform.toUpperCase()}`;
    const postType = data.segments.length > 1 ? "thread_chain" : "single";

    const [createdPost] = await db
      .insert(contentPosts)
      .values({
        workspaceId: workspace.id,
        platform: data.platform,
        contentFormat: data.contentFormat,
        socialAccountId: data.socialAccountId ?? null,
        ideaId: data.ideaId ?? null,
        brandVoiceId: data.brandVoiceId ?? null,
        pillarId: data.pillarId ?? null,
        title,
        postType,
        category: data.category ?? null,
        status: data.status,
        sourcePrompt: data.sourcePrompt ?? null,
        qualityChecks: qualityChecks as unknown as Record<string, unknown>,
        createdByAi: data.createdByAi,
      })
      .returning();

    const createdSegments = await db
      .insert(postSegments)
      .values(
        data.segments.map((seg, idx) => ({
          postId: createdPost.id,
          orderIndex: idx,
          body: seg.body,
          charCount: seg.body.length,
          mediaType: seg.mediaType ?? "none",
          mediaUrl: seg.mediaUrl ? seg.mediaUrl : null,
        }))
      )
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "post.created",
      entityType: "content_post",
      entityId: createdPost.id,
      summary: `Tạo bài ${data.platform.toUpperCase()} (${data.contentFormat}): "${createdPost.title}" (${createdPost.status}).`,
    });

    return NextResponse.json(
      { post: { ...createdPost, segments: createdSegments } },
      { status: 201 }
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể lưu bài viết.",
      },
      { status: 500 }
    );
  }
}
