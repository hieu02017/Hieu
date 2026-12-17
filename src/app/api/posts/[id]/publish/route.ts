import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, requirePublisher } from "@/lib/auth";
import { executePublishPost } from "@/lib/threads/publisher";

export const maxDuration = 60;

const publishBodySchema = z
  .object({
    threadsAccountId: z.string().uuid().nullable().optional(),
    socialAccountId: z.string().uuid().nullable().optional(),
  })
  .optional();

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = publishBodySchema.safeParse(raw);
    const { workspace } = await requirePublisher();

    const published = await executePublishPost(workspace.id, id, {
      threadsAccountId: parsed.success ? parsed.data?.threadsAccountId : null,
      socialAccountId: parsed.success ? parsed.data?.socialAccountId : null,
      trigger: "manual",
    });

    return NextResponse.json({ post: published });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    const message =
      error instanceof Error
        ? error.message
        : "Không thể xuất bản bài viết.";
    const status =
      message.includes("Chưa có tài khoản") ||
      message.includes("Chưa cấu hình") ||
      message.includes("trạng thái") ||
      message.includes("bắt buộc")
        ? 400
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
