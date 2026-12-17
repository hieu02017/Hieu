import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { pageTaskTemplates } from "@/db/schema";
import { authErrorResponse, requireAdmin, requireAuth } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const createTemplateSchema = z.object({
  title: z.string().trim().min(2, "Tên task tối thiểu 2 ký tự").max(160),
  description: z.string().trim().max(400).optional().default(""),
  platform: z
    .enum(["general", "threads", "facebook", "instagram", "tiktok"])
    .optional()
    .default("general"),
  targetCount: z.number().int().min(1).max(50).optional().default(1),
  isRequired: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
});

export async function GET() {
  try {
    const { workspace } = await requireAuth();
    const templates = await db
      .select()
      .from(pageTaskTemplates)
      .where(
        and(
          eq(pageTaskTemplates.workspaceId, workspace.id),
          eq(pageTaskTemplates.isActive, true)
        )
      )
      .orderBy(asc(pageTaskTemplates.sortOrder), asc(pageTaskTemplates.createdAt));

    return NextResponse.json({ templates });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách task mẫu của Page.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { workspace } = await requireAdmin();
    const body = await request.json();

    // Optional quick-seed preset for a social media page
    if (body?.preset === "social_starter") {
      const existing = await db
        .select({ id: pageTaskTemplates.id })
        .from(pageTaskTemplates)
        .where(eq(pageTaskTemplates.workspaceId, workspace.id));

      const starter = [
        {
          title: "Đăng bài Threads hằng ngày",
          description: "Viết hoặc duyệt & đăng ít nhất 2 bài lên Threads",
          platform: "threads" as const,
          targetCount: 2,
          isRequired: true,
          sortOrder: existing.length + 1,
        },
        {
          title: "Lên bài Facebook Page",
          description: "Đăng status/ảnh hoặc chia sẻ nội dung kéo tương tác",
          platform: "facebook" as const,
          targetCount: 1,
          isRequired: true,
          sortOrder: existing.length + 2,
        },
        {
          title: "Đăng ảnh / Reels Instagram",
          description: "Up bài feed hoặc story/Reels giữ tương tác đều",
          platform: "instagram" as const,
          targetCount: 1,
          isRequired: true,
          sortOrder: existing.length + 3,
        },
        {
          title: "Đăng video TikTok",
          description: "Up 1 clip ngắn kèm caption & hashtag đúng chủ đề",
          platform: "tiktok" as const,
          targetCount: 1,
          isRequired: false,
          sortOrder: existing.length + 4,
        },
        {
          title: "Trả lời inbox & bình luận khách",
          description: "Kiểm tra tin nhắn, rep comment trên tất cả các kênh",
          platform: "general" as const,
          targetCount: 1,
          isRequired: true,
          sortOrder: existing.length + 5,
        },
      ];

      const inserted = await db
        .insert(pageTaskTemplates)
        .values(
          starter.map((s) => ({
            workspaceId: workspace.id,
            ...s,
          }))
        )
        .returning();

      await recordActivity({
        workspaceId: workspace.id,
        action: "timesheet.preset_created",
        entityType: "page_task_template",
        summary: `Đã thêm bộ ${inserted.length} task mẫu hằng ngày cho Page "${workspace.name}".`,
      });

      return NextResponse.json({ templates: inserted }, { status: 201 });
    }

    const parsed = createTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thông tin task mẫu chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(pageTaskTemplates)
      .values({
        workspaceId: workspace.id,
        title: parsed.data.title,
        description: parsed.data.description,
        platform: parsed.data.platform,
        targetCount: parsed.data.targetCount,
        isRequired: parsed.data.isRequired,
        sortOrder: parsed.data.sortOrder,
      })
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "timesheet.template_created",
      entityType: "page_task_template",
      entityId: created.id,
      summary: `Thêm task hằng ngày cho Page "${workspace.name}": "${created.title}".`,
    });

    return NextResponse.json({ template: created }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tạo task mẫu cho Page.",
      },
      { status: 500 }
    );
  }
}
