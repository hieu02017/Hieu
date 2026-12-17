import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { integrationCredentials } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { createAIProvider, type AIProviderId } from "@/lib/ai/provider";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const testSchema = z.object({
  provider: z.enum([
    "openai",
    "anthropic",
    "gemini",
    "custom_openai",
    "meta_threads",
  ]),
});

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAdmin();
    const body = await request.json();
    const parsed = testSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Provider không hợp lệ." },
        { status: 400 }
      );
    }

    const workspace = ctx.workspace;
    const [cred] = await db
      .select()
      .from(integrationCredentials)
      .where(
        and(
          eq(integrationCredentials.workspaceId, workspace.id),
          eq(integrationCredentials.provider, parsed.data.provider)
        )
      )
      .limit(1);

    if (!cred) {
      return NextResponse.json(
        { error: "Chưa có khóa tích hợp nào được lưu cho provider này." },
        { status: 404 }
      );
    }

    const decrypted = JSON.parse(decryptSecret(cred.encryptedPayload)) as Record<
      string,
      string
    >;

    if (cred.provider === "meta_threads") {
      const hasBoth = Boolean(
        decrypted.appId?.trim() && decrypted.appSecret?.trim()
      );
      if (!hasBoth) {
        return NextResponse.json(
          {
            ok: false,
            message: "Thiếu Meta App ID hoặc App Secret.",
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        provider: "meta_threads",
        message:
          "Meta App ID & App Secret đã được giải mã hợp lệ trên server. Hãy bấm nút 'Đăng nhập & Kết nối Threads (OAuth 2.0)' để thêm tài khoản Threads.",
      });
    }

    const adapter = createAIProvider({
      provider: cred.provider as AIProviderId,
      apiKey: decrypted.apiKey,
      defaultModel: cred.defaultModel ?? "gpt-4.1-mini",
      baseUrl: cred.baseUrl,
    });

    const result = await adapter.testConnection();

    await db
      .update(integrationCredentials)
      .set({
        status: result.ok ? "verified" : "error",
        lastError: result.ok ? null : result.message,
        lastVerifiedAt: result.ok ? new Date() : cred.lastVerifiedAt,
        updatedAt: new Date(),
      })
      .where(eq(integrationCredentials.id, cred.id));

    await recordActivity({
      workspaceId: workspace.id,
      action: result.ok
        ? "integration.test_passed"
        : "integration.test_failed",
      entityType: "integration",
      entityId: cred.id,
      summary: result.message,
      metadata: {
        provider: cred.provider,
        latencyMs: result.latencyMs,
        statusCode: result.statusCode ?? null,
      },
    });

    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Lỗi khi kiểm thử kết nối tích hợp.",
      },
      { status: 500 }
    );
  }
}
