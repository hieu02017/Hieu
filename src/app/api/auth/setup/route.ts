import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db, getOrCreateDefaultWorkspace } from "@/db";
import { users } from "@/db/schema";
import {
  attachSessionCookie,
  createSessionRecord,
  hasAnyUsers,
  hashPassword,
  normalizeUsername,
} from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const setupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Tên đăng nhập tối thiểu 3 ký tự")
    .max(40)
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "Tên đăng nhập chỉ gồm chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới"
    ),
  displayName: z.string().trim().min(2, "Tên hiển thị tối thiểu 2 ký tự").max(80),
  password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự").max(128),
});

export async function POST(request: NextRequest) {
  try {
    if (await hasAnyUsers()) {
      return NextResponse.json(
        {
          error:
            "Hệ thống đã có tài khoản Admin. Vui lòng đăng nhập hoặc liên hệ Admin để tạo tài khoản nhân viên.",
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thông tin khởi tạo Admin chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const workspace = await getOrCreateDefaultWorkspace();
    const username = normalizeUsername(parsed.data.username);

    const [createdAdmin] = await db
      .insert(users)
      .values({
        username,
        displayName: parsed.data.displayName,
        passwordHash: hashPassword(parsed.data.password),
        role: "admin",
        isActive: true,
      })
      .returning({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
      });

    const { rawToken, expiresAt } = await createSessionRecord(
      createdAdmin.id,
      workspace.id
    );

    await recordActivity({
      workspaceId: workspace.id,
      action: "auth.admin_initialized",
      entityType: "user",
      entityId: createdAdmin.id,
      summary: `Khởi tạo tài khoản Admin đầu tiên (@${createdAdmin.username}).`,
    });

    const response = NextResponse.json({
      user: createdAdmin,
      activeWorkspace: workspace,
    });
    attachSessionCookie(response, rawToken, expiresAt);
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể khởi tạo tài khoản Admin.",
      },
      { status: 500 }
    );
  }
}
