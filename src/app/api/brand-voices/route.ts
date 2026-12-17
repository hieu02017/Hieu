import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { brandVoices } from "@/db/schema";
import { recordActivity } from "@/lib/activity";

const createBrandVoiceSchema = z.object({
  name: z.string().trim().min(2, "Tên Brand Voice tối thiểu 2 ký tự").max(120),
  description: z.string().trim().max(800).optional().default(""),
  toneTags: z.array(z.string().trim().min(1)).optional().default([]),
  vocabularyDos: z.array(z.string().trim().min(1)).optional().default([]),
  vocabularyDonts: z.array(z.string().trim().min(1)).optional().default([]),
  sentenceRhythm: z.string().trim().max(500).optional().default(""),
  hookStyle: z.string().trim().max(500).optional().default(""),
  emojiPolicy: z.enum(["none", "minimal", "expressive"]).optional().default("minimal"),
  samplePosts: z.array(z.string().trim().min(1)).optional().default([]),
  isDefault: z.boolean().optional().default(false),
});

export async function GET() {
  try {
    const { workspace } = await requireAuth();
    const voices = await db
      .select()
      .from(brandVoices)
      .where(eq(brandVoices.workspaceId, workspace.id))
      .orderBy(desc(brandVoices.isDefault), desc(brandVoices.updatedAt));

    return NextResponse.json({ brandVoices: voices });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách Brand Voice.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createBrandVoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thông tin Brand Voice chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const data = parsed.data;

    if (data.isDefault) {
      await db
        .update(brandVoices)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(brandVoices.workspaceId, workspace.id));
    }

    const [created] = await db
      .insert(brandVoices)
      .values({
        workspaceId: workspace.id,
        name: data.name,
        description: data.description,
        toneTags: data.toneTags,
        vocabularyDos: data.vocabularyDos,
        vocabularyDonts: data.vocabularyDonts,
        sentenceRhythm: data.sentenceRhythm,
        hookStyle: data.hookStyle,
        emojiPolicy: data.emojiPolicy,
        samplePosts: data.samplePosts,
        isDefault: data.isDefault,
      })
      .returning();

    await recordActivity({
      workspaceId: workspace.id,
      action: "brand_voice.created",
      entityType: "brand_voice",
      entityId: created.id,
      summary: `Tạo hồ sơ Brand Voice "${created.name}".`,
    });

    return NextResponse.json({ brandVoice: created }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tạo Brand Voice.",
      },
      { status: 500 }
    );
  }
}
