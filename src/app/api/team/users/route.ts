import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users, workspaceMembers, workspaces } from "@/db/schema";
import {
  authErrorResponse,
  hashPassword,
  normalizeUsername,
  requireAdmin,
} from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Tên đăng nhập tối thiểu 3 ký tự")
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, "Tên đăng nhập chỉ gồm chữ không dấu, số, ., -, _"),
  displayName: z.string().trim().min(2, "Tên hiển thị tối thiểu 2 ký tự").max(80),
  password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự").max(128),
  role: z.enum(["admin", "staff"]).default("staff"),
  workspaceIds: z.array(z.string().uuid()).optional().default([]),
  canPublish: z.boolean().optional().default(false),
});

export async function GET() {
  try {
    await requireAdmin();
    const [allUsers, allMemberships, allWorkspaces] = await Promise.all([
      db
        .select({
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(asc(users.createdAt)),
      db.select().from(workspaceMembers),
      db
        .select({ id: workspaces.id, name: workspaces.name })
        .from(workspaces)
        .orderBy(asc(workspaces.createdAt)),
    ]);

    const wsNameMap = new Map(allWorkspaces.map((w) => [w.id, w.name]));

    const enriched = allUsers.map((u) => {
      const mems = allMemberships.filter((m) => m.userId === u.id);
      return {
        ...u,
        workspaceIds: mems.map((m) => m.workspaceId),
        canPublish: u.role === "admin" ? true : mems.some((m) => m.canPublish),
        assignedWorkspaces: mems.map((m) => ({
          id: m.workspaceId,
          name: wsNameMap.get(m.workspaceId) ?? "Workspace",
          canPublish: m.canPublish,
        })),
      };
    });

    return NextResponse.json({
      users: enriched,
      workspaces: allWorkspaces,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      { error: "Không thể tải danh sách nhân viên." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAdmin();
    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Thông tin tài khoản nhân viên chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const username = normalizeUsername(parsed.data.username);
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { error: `Tên đăng nhập "${username}" đã tồn tại.` },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(users)
      .values({
        username,
        displayName: parsed.data.displayName,
        passwordHash: hashPassword(parsed.data.password),
        role: parsed.data.role,
        isActive: true,
      })
      .returning({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
      });

    if (created.role === "staff") {
      const wsIds =
        parsed.data.workspaceIds.length > 0
          ? parsed.data.workspaceIds
          : [ctx.workspace.id];
      await db.insert(workspaceMembers).values(
        wsIds.map((workspaceId) => ({
          workspaceId,
          userId: created.id,
          canPublish: parsed.data.canPublish,
        }))
      );
    }

    await recordActivity({
      workspaceId: ctx.workspace.id,
      action: "team.user_created",
      entityType: "user",
      entityId: created.id,
      summary: `Admin @${ctx.user.username} tạo tài khoản ${created.role === "admin" ? "Admin" : "Nhân viên"} @${created.username} (${created.displayName}).`,
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tạo tài khoản nhân viên.",
      },
      { status: 500 }
    );
  }
}
