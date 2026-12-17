import { NextRequest, NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, getOrCreateDefaultWorkspace } from "@/db";
import { users, workspaceMembers, workspaces } from "@/db/schema";
import {
  attachSessionCookie,
  createSessionRecord,
  normalizeUsername,
  verifyPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Vui lòng nhập tên đăng nhập"),
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu." },
        { status: 400 }
      );
    }

    const username = normalizeUsername(parsed.data.username);
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json(
        { error: "Sai tên đăng nhập hoặc mật khẩu." },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "Tài khoản này đã bị tạm khóa bởi Admin." },
        { status: 403 }
      );
    }

    let firstWorkspaceId: string | null = null;
    if (user.role === "admin") {
      const ws = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .orderBy(asc(workspaces.createdAt))
        .limit(1);
      firstWorkspaceId = ws[0]?.id ?? (await getOrCreateDefaultWorkspace()).id;
    } else {
      const memberships = await db
        .select({ workspaceId: workspaceMembers.workspaceId })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.userId, user.id));
      if (memberships.length === 0) {
        return NextResponse.json(
          {
            error:
              "Tài khoản nhân viên chưa được phân công vào Page/Workspace nào. Vui lòng liên hệ Admin.",
          },
          { status: 403 }
        );
      }
      const wsRows = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(
          inArray(
            workspaces.id,
            memberships.map((m) => m.workspaceId)
          )
        )
        .orderBy(asc(workspaces.createdAt))
        .limit(1);
      firstWorkspaceId = wsRows[0]?.id ?? null;
    }

    const { rawToken, expiresAt } = await createSessionRecord(
      user.id,
      firstWorkspaceId
    );

    const response = NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
      activeWorkspaceId: firstWorkspaceId,
    });
    attachSessionCookie(response, rawToken, expiresAt);
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Đăng nhập thất bại.",
      },
      { status: 500 }
    );
  }
}
