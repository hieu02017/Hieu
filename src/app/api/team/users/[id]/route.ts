import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users, userSessions, workspaceMembers } from "@/db/schema";
import { authErrorResponse, hashPassword, requireAdmin } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

const patchUserSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  password: z.string().min(6, "Mật khẩu mới tối thiểu 6 ký tự").max(128).optional().or(z.literal("")),
  role: z.enum(["admin", "staff"]).optional(),
  isActive: z.boolean().optional(),
  workspaceIds: z.array(z.string().uuid()).optional(),
  canPublish: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAdmin();
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Dữ liệu cập nhật nhân viên không hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    if (id === ctx.user.id && parsed.data.isActive === false) {
      return NextResponse.json(
        { error: "Không thể tự khóa tài khoản Admin đang đăng nhập." },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.displayName !== undefined)
      updates.displayName = parsed.data.displayName;
    if (parsed.data.role !== undefined) updates.role = parsed.data.role;
    if (parsed.data.isActive !== undefined)
      updates.isActive = parsed.data.isActive;
    if (parsed.data.password && parsed.data.password.length >= 6) {
      updates.passwordHash = hashPassword(parsed.data.password);
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, id))
      .returning({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
        isActive: users.isActive,
      });

    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản." },
        { status: 404 }
      );
    }

    if (parsed.data.isActive === false) {
      await db.delete(userSessions).where(eq(userSessions.userId, id));
    }

    if (
      updated.role === "staff" &&
      (parsed.data.workspaceIds !== undefined ||
        parsed.data.canPublish !== undefined)
    ) {
      const existingMems = await db
        .select()
        .from(workspaceMembers)
        .where(eq(workspaceMembers.userId, id));
      const wsIds =
        parsed.data.workspaceIds ?? existingMems.map((m) => m.workspaceId);
      const canPublish =
        parsed.data.canPublish ?? existingMems.some((m) => m.canPublish);

      await db.delete(workspaceMembers).where(eq(workspaceMembers.userId, id));
      if (wsIds.length > 0) {
        await db.insert(workspaceMembers).values(
          wsIds.map((workspaceId) => ({
            workspaceId,
            userId: id,
            canPublish,
          }))
        );
      }
    }

    await recordActivity({
      workspaceId: ctx.workspace.id,
      action: "team.user_updated",
      entityType: "user",
      entityId: updated.id,
      summary: `Admin @${ctx.user.username} cập nhật quyền/thông tin tài khoản @${updated.username}.`,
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
            : "Không thể cập nhật tài khoản.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAdmin();
    const { id } = await context.params;
    if (id === ctx.user.id) {
      return NextResponse.json(
        { error: "Không thể tự xóa tài khoản Admin đang đăng nhập." },
        { status: 400 }
      );
    }

    const [deleted] = await db
      .delete(users)
      .where(eq(users.id, id))
      .returning({ id: users.id, username: users.username });

    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản cần xóa." },
        { status: 404 }
      );
    }

    await recordActivity({
      workspaceId: ctx.workspace.id,
      action: "team.user_deleted",
      entityType: "user",
      entityId: deleted.id,
      summary: `Admin @${ctx.user.username} đã xóa tài khoản @${deleted.username}.`,
    });

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể xóa tài khoản.",
      },
      { status: 500 }
    );
  }
}
