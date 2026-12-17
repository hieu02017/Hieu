import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { integrationCredentials } from "@/db/schema";
import {
  encryptSecret,
  isEncryptionConfigured,
  maskSecret,
} from "@/lib/crypto";
import { AI_PROVIDER_CATALOG, type AIProviderId } from "@/lib/ai/provider";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const saveAiCredentialSchema = z.object({
  type: z.literal("ai"),
  provider: z.enum(["openai", "anthropic", "gemini", "custom_openai"]),
  apiKey: z.string().trim().min(6, "API key quá ngắn"),
  defaultModel: z.string().trim().min(1, "Vui lòng chọn hoặc nhập model"),
  baseUrl: z.string().trim().url("Base URL không hợp lệ").optional().or(z.literal("")),
  label: z.string().trim().max(80).optional(),
  setActive: z.boolean().optional().default(true),
});

const saveMetaCredentialSchema = z.object({
  type: z.literal("meta_threads"),
  appId: z.string().trim().min(4, "Meta App ID không hợp lệ"),
  appSecret: z.string().trim().min(8, "Meta App Secret không hợp lệ"),
});

const saveCredentialSchema = z.discriminatedUnion("type", [
  saveAiCredentialSchema,
  saveMetaCredentialSchema,
]);

export async function GET() {
  try {
    const ctx = await requireAdmin();
    const workspace = ctx.workspace;
    const rows = await db
      .select({
        id: integrationCredentials.id,
        provider: integrationCredentials.provider,
        label: integrationCredentials.label,
        keyHint: integrationCredentials.keyHint,
        defaultModel: integrationCredentials.defaultModel,
        baseUrl: integrationCredentials.baseUrl,
        isActive: integrationCredentials.isActive,
        status: integrationCredentials.status,
        lastError: integrationCredentials.lastError,
        lastVerifiedAt: integrationCredentials.lastVerifiedAt,
        updatedAt: integrationCredentials.updatedAt,
      })
      .from(integrationCredentials)
      .where(eq(integrationCredentials.workspaceId, workspace.id));

    const allCreds = await db
      .select({ provider: integrationCredentials.provider, isActive: integrationCredentials.isActive })
      .from(integrationCredentials);

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
      "http://localhost:3000";
    const metaRedirectUri =
      process.env.META_THREADS_REDIRECT_URI ||
      `${appUrl}/api/auth/threads/callback`;

    return NextResponse.json({
      encryptionConfigured: isEncryptionConfigured(),
      metaRedirectUri,
      catalog: AI_PROVIDER_CATALOG,
      integrations: rows,
      hasSharedAiKey: allCreds.some((c) => c.provider !== "meta_threads" && c.isActive),
      hasSharedMetaApp: allCreds.some((c) => c.provider === "meta_threads"),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách tích hợp.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!isEncryptionConfigured()) {
      return NextResponse.json(
        {
          error:
            "APP_ENCRYPTION_KEY chưa được cấu hình trên server. Không thể lưu khóa bảo mật.",
        },
        { status: 500 }
      );
    }

    const body = await request.json();
    const parsed = saveCredentialSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thông tin cấu hình chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const ctx = await requireAdmin();
    const workspace = ctx.workspace;
    const data = parsed.data;

    if (data.type === "ai") {
      const providerKey: AIProviderId = data.provider;
      const encryptedPayload = encryptSecret(
        JSON.stringify({ apiKey: data.apiKey })
      );
      const keyHint = maskSecret(data.apiKey);
      const label =
        data.label?.trim() || AI_PROVIDER_CATALOG[providerKey].name;
      const baseUrl =
        data.baseUrl?.trim() || AI_PROVIDER_CATALOG[providerKey].defaultBaseUrl;

      if (data.setActive) {
        const existingAi = await db
          .select({ id: integrationCredentials.id, provider: integrationCredentials.provider })
          .from(integrationCredentials)
          .where(eq(integrationCredentials.workspaceId, workspace.id));

        for (const item of existingAi) {
          if (item.provider !== "meta_threads" && item.provider !== providerKey) {
            await db
              .update(integrationCredentials)
              .set({ isActive: false, updatedAt: new Date() })
              .where(eq(integrationCredentials.id, item.id));
          }
        }
      }

      const [saved] = await db
        .insert(integrationCredentials)
        .values({
          workspaceId: workspace.id,
          provider: providerKey,
          label,
          encryptedPayload,
          keyHint,
          defaultModel: data.defaultModel,
          baseUrl,
          isActive: data.setActive,
          status: "configured",
          lastError: null,
          lastVerifiedAt: null,
        })
        .onConflictDoUpdate({
          target: [
            integrationCredentials.workspaceId,
            integrationCredentials.provider,
          ],
          set: {
            label,
            encryptedPayload,
            keyHint,
            defaultModel: data.defaultModel,
            baseUrl,
            isActive: data.setActive,
            status: "configured",
            lastError: null,
            lastVerifiedAt: null,
            updatedAt: new Date(),
          },
        })
        .returning({
          id: integrationCredentials.id,
          provider: integrationCredentials.provider,
          label: integrationCredentials.label,
          keyHint: integrationCredentials.keyHint,
          defaultModel: integrationCredentials.defaultModel,
          baseUrl: integrationCredentials.baseUrl,
          isActive: integrationCredentials.isActive,
          status: integrationCredentials.status,
          lastError: integrationCredentials.lastError,
          lastVerifiedAt: integrationCredentials.lastVerifiedAt,
          updatedAt: integrationCredentials.updatedAt,
        });

      await recordActivity({
        workspaceId: workspace.id,
        action: "integration.ai_saved",
        entityType: "integration",
        entityId: saved.id,
        summary: `Đã mã hóa và lưu khóa AI Provider ${label} (model: ${data.defaultModel}, khóa: ${keyHint}).`,
        metadata: { provider: providerKey, model: data.defaultModel },
      });

      return NextResponse.json({ integration: saved });
    }

    const encryptedMeta = encryptSecret(
      JSON.stringify({ appId: data.appId, appSecret: data.appSecret })
    );
    const keyHint = `App ID: ${maskSecret(data.appId)}`;

    const [savedMeta] = await db
      .insert(integrationCredentials)
      .values({
        workspaceId: workspace.id,
        provider: "meta_threads",
        label: "Meta Threads Official App",
        encryptedPayload: encryptedMeta,
        keyHint,
        defaultModel: null,
        baseUrl: "https://graph.threads.net/v1.0",
        isActive: true,
        status: "configured",
        lastError: null,
        lastVerifiedAt: null,
      })
      .onConflictDoUpdate({
        target: [
          integrationCredentials.workspaceId,
          integrationCredentials.provider,
        ],
        set: {
          encryptedPayload: encryptedMeta,
          keyHint,
          status: "configured",
          lastError: null,
          lastVerifiedAt: null,
          updatedAt: new Date(),
        },
      })
      .returning({
        id: integrationCredentials.id,
        provider: integrationCredentials.provider,
        label: integrationCredentials.label,
        keyHint: integrationCredentials.keyHint,
        defaultModel: integrationCredentials.defaultModel,
        baseUrl: integrationCredentials.baseUrl,
        isActive: integrationCredentials.isActive,
        status: integrationCredentials.status,
        lastError: integrationCredentials.lastError,
        lastVerifiedAt: integrationCredentials.lastVerifiedAt,
        updatedAt: integrationCredentials.updatedAt,
      });

    await recordActivity({
      workspaceId: workspace.id,
      action: "integration.meta_saved",
      entityType: "integration",
      entityId: savedMeta.id,
      summary: `Đã mã hóa và lưu thông tin Meta Threads App (${keyHint}).`,
      metadata: { provider: "meta_threads" },
    });

    return NextResponse.json({ integration: savedMeta });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể lưu cấu hình tích hợp.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await requireAdmin();
    const provider = request.nextUrl.searchParams.get("provider");
    const validProviders = [
      "openai",
      "anthropic",
      "gemini",
      "custom_openai",
      "meta_threads",
    ] as const;

    if (
      !provider ||
      !validProviders.includes(provider as (typeof validProviders)[number])
    ) {
      return NextResponse.json(
        { error: "Tham số provider không hợp lệ." },
        { status: 400 }
      );
    }

    const workspace = ctx.workspace;
    const deleted = await db
      .delete(integrationCredentials)
      .where(
        and(
          eq(integrationCredentials.workspaceId, workspace.id),
          eq(
            integrationCredentials.provider,
            provider as (typeof validProviders)[number]
          )
        )
      )
      .returning({
        id: integrationCredentials.id,
        provider: integrationCredentials.provider,
      });

    if (deleted.length === 0) {
      return NextResponse.json(
        { error: "Không tìm thấy cấu hình tích hợp để xóa." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: workspace.id,
      action: "integration.deleted",
      entityType: "integration",
      entityId: deleted[0].id,
      summary: `Đã xóa khóa tích hợp ${provider}.`,
      metadata: { provider },
    });

    return NextResponse.json({ deleted: true, provider });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể xóa cấu hình tích hợp.",
      },
      { status: 500 }
    );
  }
}
