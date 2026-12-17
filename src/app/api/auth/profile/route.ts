import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  authErrorResponse,
  hashPassword,
  normalizeUsername,
  requireAuth,
  verifyPassword,
} from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const updateProfileSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Tên đăng nhập tối thiểu 3 ký tự")
    .max(40)
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "Tên đăng nhập chỉ gồm chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới"
    )
    .optional(),
  displayName: z
    .string()
    .trim()
    .min(2, "Tên hiển thị tối thiểu 2 ký tự")
    .max(80)
    .optional(),
  currentPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại để xác nhận"),
  newPassword: z
    .string()
    .min(6, "Mật khẩu mới tối thiểu 6 ký tự")
    .max(128)
    .optional()
    .or(z.literal("")),
});

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const body = await request.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thông tin cập nhật tài khoản chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const [currentUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, ctx.user.id))
      .limit(1);

    if (!currentUser) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản." },
        { status: 404 }
      );
    }

    if (!verifyPassword(parsed.data.currentPassword, currentUser.passwordHash)) {
      return NextResponse.json(
        { error: "Mật khẩu hiện tại không đúng." },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    const changedFields: string[] = [];

    if (parsed.data.username) {
      const normalized = normalizeUsername(parsed.data.username);
      if (normalized !== currentUser.username) {
        const conflict = await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(eq(users.username, normalized), ne(users.id, currentUser.id))
          )
          .limit(1);
        if (conflict.length > 0) {
          return NextResponse.json(
            { error: `Tên đăng nhập "${normalized}" đã được sử dụng.` },
            { status: 409 }
          );
        }
        updates.username = normalized;
        changedFields.push("username");
      }
    }

    if (
      parsed.data.displayName &&
      parsed.data.displayName !== currentUser.displayName
    ) {
      updates.displayName = parsed.data.displayName;
      changedFields.push("displayName");
    }

    if (parsed.data.newPassword && parsed.data.newPassword.length >= 6) {
      updates.passwordHash = hashPassword(parsed.data.newPassword);
      changedFields.push("password");
    }

    if (changedFields.length === 0) {
      return NextResponse.json({
        user: {
          id: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.displayName,
          role: currentUser.role,
        },
        message: "Không có thay đổi nào cần lưu.",
      });
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, currentUser.id))
      .returning({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
      });

    await recordActivity({
      workspaceId: ctx.workspace.id,
      action: "auth.profile_updated",
      entityType: "user",
      entityId: updated.id,
      summary: `Tài khoản @${updated.username} đã cập nhật thông tin cá nhân (${changedFields.join(", ")}).`,
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể cập nhật thông tin tài khoản.",
      },
      { status: 500 }
    );
  }
}
