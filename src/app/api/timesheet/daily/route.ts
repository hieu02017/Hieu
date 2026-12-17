import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  dailyAttendance,
  dailyTaskLogs,
  pageTaskTemplates,
  users,
} from "@/db/schema";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";

function getTodayDateString(timezone = "Asia/Ho_Chi_Minh"): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function isValidDateString(d: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(d);
}

const dailyActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("check_in"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().max(500).optional().default(""),
    userId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("check_out"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().max(500).optional(),
    userId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("set_status"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(["working", "completed", "leave"]),
    note: z.string().max(500).optional(),
    userId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("toggle_task"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    logId: z.string().uuid().optional(),
    templateId: z.string().uuid().optional(),
    isCompleted: z.boolean(),
    completedCount: z.number().int().min(0).max(50).optional(),
    proofUrl: z.string().trim().max(500).optional().nullable(),
    note: z.string().trim().max(500).optional(),
    userId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("add_adhoc_task"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    title: z.string().trim().min(2, "Nhập tên công việc").max(160),
    platform: z
      .enum(["general", "threads", "facebook", "instagram", "tiktok"])
      .optional()
      .default("general"),
    targetCount: z.number().int().min(1).max(50).optional().default(1),
    isRequired: z.boolean().optional().default(false),
    userId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal("delete_task_log"),
    logId: z.string().uuid(),
    userId: z.string().uuid().optional(),
  }),
]);

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const rawDate = request.nextUrl.searchParams.get("date");
    const workDate =
      rawDate && isValidDateString(rawDate)
        ? rawDate
        : getTodayDateString(ctx.workspace.timezone);

    const requestedUserId = request.nextUrl.searchParams.get("userId");
    const targetUserId =
      ctx.isAdmin && requestedUserId ? requestedUserId : ctx.user.id;

    const [targetUser] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
      })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    const [attendanceRows, templates, logs] = await Promise.all([
      db
        .select()
        .from(dailyAttendance)
        .where(
          and(
            eq(dailyAttendance.workspaceId, ctx.workspace.id),
            eq(dailyAttendance.userId, targetUserId),
            eq(dailyAttendance.workDate, workDate)
          )
        )
        .limit(1),
      db
        .select()
        .from(pageTaskTemplates)
        .where(
          and(
            eq(pageTaskTemplates.workspaceId, ctx.workspace.id),
            eq(pageTaskTemplates.isActive, true)
          )
        )
        .orderBy(
          asc(pageTaskTemplates.sortOrder),
          asc(pageTaskTemplates.createdAt)
        ),
      db
        .select()
        .from(dailyTaskLogs)
        .where(
          and(
            eq(dailyTaskLogs.workspaceId, ctx.workspace.id),
            eq(dailyTaskLogs.userId, targetUserId),
            eq(dailyTaskLogs.workDate, workDate)
          )
        )
        .orderBy(asc(dailyTaskLogs.createdAt)),
    ]);

    const logByTemplateId = new Map(
      logs.filter((l) => l.templateId).map((l) => [l.templateId!, l])
    );

    const mergedTasks = [
      ...templates.map((tpl) => {
        const log = logByTemplateId.get(tpl.id);
        return {
          key: log ? log.id : `tpl-${tpl.id}`,
          logId: log?.id ?? null,
          templateId: tpl.id,
          isAdhoc: false,
          title: tpl.title,
          description: tpl.description,
          platform: tpl.platform,
          targetCount: tpl.targetCount,
          completedCount: log?.completedCount ?? 0,
          isRequired: tpl.isRequired,
          isCompleted: log?.isCompleted ?? false,
          proofUrl: log?.proofUrl ?? "",
          note: log?.note ?? "",
          completedAt: log?.completedAt ?? null,
        };
      }),
      ...logs
        .filter((l) => !l.templateId)
        .map((l) => ({
          key: l.id,
          logId: l.id,
          templateId: null,
          isAdhoc: true,
          title: l.title,
          description: "",
          platform: l.platform,
          targetCount: l.targetCount,
          completedCount: l.completedCount,
          isRequired: l.isRequired,
          isCompleted: l.isCompleted,
          proofUrl: l.proofUrl ?? "",
          note: l.note,
          completedAt: l.completedAt,
        })),
    ];

    const totalTasks = mergedTasks.length;
    const completedTasks = mergedTasks.filter((t) => t.isCompleted).length;
    const requiredTasks = mergedTasks.filter((t) => t.isRequired);
    const requiredCompleted = requiredTasks.filter((t) => t.isCompleted).length;

    return NextResponse.json({
      date: workDate,
      workspace: {
        id: ctx.workspace.id,
        name: ctx.workspace.name,
      },
      targetUser: targetUser ?? ctx.user,
      attendance: attendanceRows[0] ?? null,
      tasks: mergedTasks,
      stats: {
        totalTasks,
        completedTasks,
        requiredTotal: requiredTasks.length,
        requiredCompleted,
        completionPct:
          totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        kpiMet:
          requiredTasks.length > 0 && requiredCompleted === requiredTasks.length,
      },
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải dữ liệu chấm công trong ngày.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const body = await request.json();
    const parsed = dailyActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Yêu cầu chấm công / cập nhật task chưa hợp lệ.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const targetUserId =
      ctx.isAdmin && data.userId ? data.userId : ctx.user.id;

    if (data.action === "delete_task_log") {
      const [deleted] = await db
        .delete(dailyTaskLogs)
        .where(
          and(
            eq(dailyTaskLogs.id, data.logId),
            eq(dailyTaskLogs.workspaceId, ctx.workspace.id),
            eq(dailyTaskLogs.userId, targetUserId)
          )
        )
        .returning({ id: dailyTaskLogs.id });
      if (!deleted) {
        return NextResponse.json(
          { error: "Không tìm thấy task phát sinh cần xóa." },
          { status: 404 }
        );
      }
      return NextResponse.json({ deleted: true });
    }

    if (data.action === "check_in") {
      const [existing] = await db
        .select()
        .from(dailyAttendance)
        .where(
          and(
            eq(dailyAttendance.workspaceId, ctx.workspace.id),
            eq(dailyAttendance.userId, targetUserId),
            eq(dailyAttendance.workDate, data.date)
          )
        )
        .limit(1);

      const now = new Date();
      const record = existing
        ? (
            await db
              .update(dailyAttendance)
              .set({
                checkedInAt: existing.checkedInAt ?? now,
                status: existing.checkedOutAt ? "completed" : "working",
                note: data.note || existing.note,
                updatedAt: now,
              })
              .where(eq(dailyAttendance.id, existing.id))
              .returning()
          )[0]
        : (
            await db
              .insert(dailyAttendance)
              .values({
                workspaceId: ctx.workspace.id,
                userId: targetUserId,
                workDate: data.date,
                checkedInAt: now,
                status: "working",
                note: data.note,
              })
              .returning()
          )[0];

      await recordActivity({
        workspaceId: ctx.workspace.id,
        action: "timesheet.check_in",
        entityType: "daily_attendance",
        entityId: record.id,
        summary: `@${ctx.user.username} chấm công vào ca ngày ${data.date} (${ctx.workspace.name}).`,
      });

      return NextResponse.json({ attendance: record });
    }

    if (data.action === "check_out") {
      const now = new Date();
      const [existing] = await db
        .select()
        .from(dailyAttendance)
        .where(
          and(
            eq(dailyAttendance.workspaceId, ctx.workspace.id),
            eq(dailyAttendance.userId, targetUserId),
            eq(dailyAttendance.workDate, data.date)
          )
        )
        .limit(1);

      const record = existing
        ? (
            await db
              .update(dailyAttendance)
              .set({
                checkedInAt: existing.checkedInAt ?? now,
                checkedOutAt: now,
                status: "completed",
                ...(data.note !== undefined ? { note: data.note } : {}),
                updatedAt: now,
              })
              .where(eq(dailyAttendance.id, existing.id))
              .returning()
          )[0]
        : (
            await db
              .insert(dailyAttendance)
              .values({
                workspaceId: ctx.workspace.id,
                userId: targetUserId,
                workDate: data.date,
                checkedInAt: now,
                checkedOutAt: now,
                status: "completed",
                note: data.note ?? "",
              })
              .returning()
          )[0];

      await recordActivity({
        workspaceId: ctx.workspace.id,
        action: "timesheet.check_out",
        entityType: "daily_attendance",
        entityId: record.id,
        summary: `@${ctx.user.username} kết thúc ca ngày ${data.date} (${ctx.workspace.name}).`,
      });

      return NextResponse.json({ attendance: record });
    }

    if (data.action === "set_status") {
      const now = new Date();
      const [existing] = await db
        .select()
        .from(dailyAttendance)
        .where(
          and(
            eq(dailyAttendance.workspaceId, ctx.workspace.id),
            eq(dailyAttendance.userId, targetUserId),
            eq(dailyAttendance.workDate, data.date)
          )
        )
        .limit(1);

      const record = existing
        ? (
            await db
              .update(dailyAttendance)
              .set({
                status: data.status,
                ...(data.note !== undefined ? { note: data.note } : {}),
                updatedAt: now,
              })
              .where(eq(dailyAttendance.id, existing.id))
              .returning()
          )[0]
        : (
            await db
              .insert(dailyAttendance)
              .values({
                workspaceId: ctx.workspace.id,
                userId: targetUserId,
                workDate: data.date,
                checkedInAt: data.status === "leave" ? null : now,
                status: data.status,
                note: data.note ?? "",
              })
              .returning()
          )[0];

      return NextResponse.json({ attendance: record });
    }

    if (data.action === "add_adhoc_task") {
      const [created] = await db
        .insert(dailyTaskLogs)
        .values({
          workspaceId: ctx.workspace.id,
          userId: targetUserId,
          workDate: data.date,
          templateId: null,
          title: data.title,
          platform: data.platform,
          targetCount: data.targetCount,
          completedCount: 0,
          isRequired: data.isRequired,
          isCompleted: false,
        })
        .returning();

      return NextResponse.json({ taskLog: created }, { status: 201 });
    }

    // action === "toggle_task"
    const now = new Date();

    // Auto check-in if user checks off a task without clicking Check-in first
    if (data.isCompleted) {
      const [att] = await db
        .select({ id: dailyAttendance.id })
        .from(dailyAttendance)
        .where(
          and(
            eq(dailyAttendance.workspaceId, ctx.workspace.id),
            eq(dailyAttendance.userId, targetUserId),
            eq(dailyAttendance.workDate, data.date)
          )
        )
        .limit(1);

      if (!att) {
        await db.insert(dailyAttendance).values({
          workspaceId: ctx.workspace.id,
          userId: targetUserId,
          workDate: data.date,
          checkedInAt: now,
          status: "working",
        });
      }
    }

    if (data.logId) {
      const [existingLog] = await db
        .select()
        .from(dailyTaskLogs)
        .where(
          and(
            eq(dailyTaskLogs.id, data.logId),
            eq(dailyTaskLogs.workspaceId, ctx.workspace.id),
            eq(dailyTaskLogs.userId, targetUserId)
          )
        )
        .limit(1);

      if (!existingLog) {
        return NextResponse.json(
          { error: "Không tìm thấy bản ghi task." },
          { status: 404 }
        );
      }

      const [updated] = await db
        .update(dailyTaskLogs)
        .set({
          isCompleted: data.isCompleted,
          completedCount:
            data.completedCount ??
            (data.isCompleted ? existingLog.targetCount : 0),
          proofUrl:
            data.proofUrl !== undefined
              ? data.proofUrl || null
              : existingLog.proofUrl,
          note: data.note !== undefined ? data.note : existingLog.note,
          completedAt: data.isCompleted ? now : null,
          updatedAt: now,
        })
        .where(eq(dailyTaskLogs.id, existingLog.id))
        .returning();

      return NextResponse.json({ taskLog: updated });
    }

    if (!data.templateId) {
      return NextResponse.json(
        { error: "Thiếu templateId hoặc logId." },
        { status: 400 }
      );
    }

    const [tpl] = await db
      .select()
      .from(pageTaskTemplates)
      .where(
        and(
          eq(pageTaskTemplates.id, data.templateId),
          eq(pageTaskTemplates.workspaceId, ctx.workspace.id)
        )
      )
      .limit(1);

    if (!tpl) {
      return NextResponse.json(
        { error: "Không tìm thấy task mẫu." },
        { status: 404 }
      );
    }

    const [existingByTpl] = await db
      .select()
      .from(dailyTaskLogs)
      .where(
        and(
          eq(dailyTaskLogs.workspaceId, ctx.workspace.id),
          eq(dailyTaskLogs.userId, targetUserId),
          eq(dailyTaskLogs.workDate, data.date),
          eq(dailyTaskLogs.templateId, tpl.id)
        )
      )
      .limit(1);

    const saved = existingByTpl
      ? (
          await db
            .update(dailyTaskLogs)
            .set({
              isCompleted: data.isCompleted,
              completedCount:
                data.completedCount ?? (data.isCompleted ? tpl.targetCount : 0),
              proofUrl:
                data.proofUrl !== undefined
                  ? data.proofUrl || null
                  : existingByTpl.proofUrl,
              note: data.note !== undefined ? data.note : existingByTpl.note,
              completedAt: data.isCompleted ? now : null,
              updatedAt: now,
            })
            .where(eq(dailyTaskLogs.id, existingByTpl.id))
            .returning()
        )[0]
      : (
          await db
            .insert(dailyTaskLogs)
            .values({
              workspaceId: ctx.workspace.id,
              userId: targetUserId,
              workDate: data.date,
              templateId: tpl.id,
              title: tpl.title,
              platform: tpl.platform,
              targetCount: tpl.targetCount,
              completedCount:
                data.completedCount ?? (data.isCompleted ? tpl.targetCount : 0),
              isRequired: tpl.isRequired,
              isCompleted: data.isCompleted,
              proofUrl: data.proofUrl || null,
              note: data.note ?? "",
              completedAt: data.isCompleted ? now : null,
            })
            .returning()
        )[0];

    return NextResponse.json({ taskLog: saved });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể cập nhật chấm công / task.",
      },
      { status: 500 }
    );
  }
}
