import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";
import { authErrorResponse, requireAdmin, requireAuth } from "@/lib/auth";
import { encryptSecret, maskSecret } from "@/lib/crypto";
import { verifySocialAccountToken } from "@/lib/social/client";
import { recordActivity } from "@/lib/activity";

const upsertSocialAccountSchema = z.object({
  platform: z.enum(["facebook", "instagram", "tiktok"]),
  accountName: z.string().trim().min(2, "Tên tài khoản tối thiểu 2 ký tự").max(120),
  externalAccountId: z
    .string()
    .trim()
    .min(2, "Nhập Page ID / IG User ID / TikTok Handle")
    .max(120),
  accessToken: z.string().trim().optional().default(""),
  verifyNow: z.boolean().optional().default(true),
});

export async function GET() {
  try {
    const { workspace } = await requireAuth();
    const rows = await db
      .select({
        id: socialAccounts.id,
        platform: socialAccounts.platform,
        accountName: socialAccounts.accountName,
        externalAccountId: socialAccounts.externalAccountId,
        tokenHint: socialAccounts.tokenHint,
        tokenExpiresAt: socialAccounts.tokenExpiresAt,
        status: socialAccounts.status,
        lastError: socialAccounts.lastError,
        createdAt: socialAccounts.createdAt,
        updatedAt: socialAccounts.updatedAt,
      })
      .from(socialAccounts)
      .where(eq(socialAccounts.workspaceId, workspace.id))
      .orderBy(desc(socialAccounts.createdAt));

    return NextResponse.json({ accounts: rows });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải danh sách tài khoản mạng xã hội.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { workspace } = await requireAdmin();
    const body = await request.json();
    const parsed = upsertSocialAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thông tin tài khoản mạng xã hội chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { platform, accountName, externalAccountId, accessToken, verifyNow } =
      parsed.data;

    let status = accessToken ? "connected" : "manual_only";
    let lastError: string | null = null;
    let resolvedName = accountName;

    if (accessToken && verifyNow) {
      const check = await verifySocialAccountToken({
        platform,
        externalAccountId,
        accessToken,
      });
      if (check.ok) {
        status = "connected";
        if (check.verifiedName && !accountName) {
          resolvedName = check.verifiedName;
        }
      } else {
        status = "error";
        lastError = check.error ?? "Token chưa xác thực được.";
      }
    }

    const encrypted = accessToken ? encryptSecret(accessToken) : "";
    const hint = accessToken ? maskSecret(accessToken) : "Chế độ đăng tay";

    const [existing] = await db
      .select()
      .from(socialAccounts)
      .where(
        and(
          eq(socialAccounts.workspaceId, workspace.id),
          eq(socialAccounts.platform, platform),
          eq(socialAccounts.externalAccountId, externalAccountId)
        )
      )
      .limit(1);

    const saved = existing
      ? (
          await db
            .update(socialAccounts)
            .set({
              accountName: resolvedName,
              ...(accessToken
                ? { accessTokenEncrypted: encrypted, tokenHint: hint }
                : {}),
              status,
              lastError,
              updatedAt: new Date(),
            })
            .where(eq(socialAccounts.id, existing.id))
            .returning({
              id: socialAccounts.id,
              platform: socialAccounts.platform,
              accountName: socialAccounts.accountName,
              externalAccountId: socialAccounts.externalAccountId,
              tokenHint: socialAccounts.tokenHint,
              status: socialAccounts.status,
              lastError: socialAccounts.lastError,
            })
        )[0]
      : (
          await db
            .insert(socialAccounts)
            .values({
              workspaceId: workspace.id,
              platform,
              accountName: resolvedName,
              externalAccountId,
              accessTokenEncrypted: encrypted,
              tokenHint: hint,
              status,
              lastError,
            })
            .returning({
              id: socialAccounts.id,
              platform: socialAccounts.platform,
              accountName: socialAccounts.accountName,
              externalAccountId: socialAccounts.externalAccountId,
              tokenHint: socialAccounts.tokenHint,
              status: socialAccounts.status,
              lastError: socialAccounts.lastError,
            })
        )[0];

    await recordActivity({
      workspaceId: workspace.id,
      action: "social.account_saved",
      entityType: "social_account",
      entityId: saved.id,
      summary: `Đã cấu hình tài khoản ${platform.toUpperCase()} "${saved.accountName}" (${saved.status}).`,
    });

    return NextResponse.json({ account: saved }, { status: existing ? 200 : 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể lưu tài khoản mạng xã hội.",
      },
      { status: 500 }
    );
  }
}
