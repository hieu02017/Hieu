import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  dailyTaskLogs,
  pageTaskTemplates,
  users,
  workspaces,
} from "@/db/schema";
import { authErrorResponse, requireAuth } from "@/lib/auth";

function getMonthBounds(monthParam?: string | null) {
  const now = new Date();
  const fallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const month =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : fallback;
  const [yStr, mStr] = month.split("-");
  const year = Number(yStr);
  const mon = Number(mStr);
  const lastDay = new Date(year, mon, 0).getDate();
  return {
    month,
    startDate: `${month}-01`,
    endDate: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDateTimeVN(d: Date | string | null | undefined): string {
  if (!d) return "";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      hour12: false,
    }).format(new Date(d));
  } catch {
    return "";
  }
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const { month, startDate, endDate } = getMonthBounds(
      request.nextUrl.searchParams.get("month")
    );
    const workspaceFilter =
      request.nextUrl.searchParams.get("workspaceId") || ctx.workspace.id;
    const userFilter = request.nextUrl.searchParams.get("userId") || "all";
    const format = request.nextUrl.searchParams.get("format") || "json";

    const allowedWorkspaceIds = ctx.accessibleWorkspaces.map((w) => w.id);
    const targetWorkspaceIds =
      workspaceFilter === "all"
        ? allowedWorkspaceIds
        : allowedWorkspaceIds.includes(workspaceFilter)
          ? [workspaceFilter]
          : [ctx.workspace.id];

    const targetUserId = ctx.isAdmin
      ? userFilter === "all"
        ? null
        : userFilter
      : ctx.user.id;

    const taskConditions = [
      inArray(dailyTaskLogs.workspaceId, targetWorkspaceIds),
      gte(dailyTaskLogs.workDate, startDate),
      lte(dailyTaskLogs.workDate, endDate),
    ];
    if (targetUserId) {
      taskConditions.push(eq(dailyTaskLogs.userId, targetUserId));
    }

    const [taskRows, allUsers, allWorkspaces, activeTemplates] =
      await Promise.all([
        db
          .select()
          .from(dailyTaskLogs)
          .where(and(...taskConditions))
          .orderBy(asc(dailyTaskLogs.workDate), asc(dailyTaskLogs.createdAt)),
        db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            role: users.role,
            isActive: users.isActive,
          })
          .from(users),
        db
          .select({ id: workspaces.id, name: workspaces.name })
          .from(workspaces)
          .where(inArray(workspaces.id, targetWorkspaceIds)),
        db
          .select()
          .from(pageTaskTemplates)
          .where(
            and(
              inArray(pageTaskTemplates.workspaceId, targetWorkspaceIds),
              eq(pageTaskTemplates.isActive, true)
            )
          ),
      ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const wsMap = new Map(allWorkspaces.map((w) => [w.id, w]));
    const requiredTplCountByWs = new Map<string, number>();
    for (const tpl of activeTemplates) {
      if (tpl.isRequired) {
        requiredTplCountByWs.set(
          tpl.workspaceId,
          (requiredTplCountByWs.get(tpl.workspaceId) ?? 0) + 1
        );
      }
    }

    // Export 1 row per Task for easy task-based payroll in Excel
    if (format === "csv") {
      const header = [
        "Ngay",
        "Page / Workspace",
        "Nhan vien",
        "Username",
        "Kenh",
        "Ten Task",
        "So luong hoan thanh",
        "Muc tieu KPI",
        "Bat buoc",
        "Trang thai",
        "Thoi gian cap nhat",
        "Link bai / Bang chung",
        "Ghi chu",
      ];
      const lines = [
        header.map(csvEscape).join(","),
        ...taskRows.map((t) => {
          const user = userMap.get(t.userId);
          const ws = wsMap.get(t.workspaceId);
          return [
            t.workDate,
            ws?.name ?? "Page",
            user?.displayName ?? "Nhân viên",
            `@${user?.username ?? "unknown"}`,
            t.platform.toUpperCase(),
            t.title,
            t.completedCount,
            t.targetCount,
            t.isRequired ? "Co" : "Khong",
            t.isCompleted ? "HOAN THANH" : "CHUA XONG",
            formatDateTimeVN(t.completedAt ?? t.updatedAt),
            t.proofUrl ?? "",
            t.note,
          ]
            .map(csvEscape)
            .join(",");
        }),
      ];

      const csvContent = "\uFEFF" + lines.join("\r\n");
      return new NextResponse(csvContent, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="cham-cong-task-${month}.csv"`,
        },
      });
    }

    // Group daily task records by (workDate + workspaceId + userId)
    const tasksByKey = new Map<string, typeof taskRows>();
    for (const t of taskRows) {
      const k = `${t.workDate}|${t.workspaceId}|${t.userId}`;
      const arr = tasksByKey.get(k) ?? [];
      arr.push(t);
      tasksByKey.set(k, arr);
    }

    const dailyRecords = Array.from(tasksByKey.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([k, logs]) => {
        const [workDate, workspaceId, userId] = k.split("|");
        const user = userMap.get(userId);
        const ws = wsMap.get(workspaceId);
        const completedCount = logs.filter((l) => l.isCompleted).length;
        const unitsCompleted = logs.reduce(
          (sum, l) => sum + (l.completedCount || (l.isCompleted ? l.targetCount : 0)),
          0
        );
        const requiredTemplatesCount = requiredTplCountByWs.get(workspaceId) ?? 0;
        const requiredCompletedCount = logs.filter(
          (l) => l.isRequired && l.isCompleted
        ).length;
        const totalExpected = Math.max(logs.length, requiredTemplatesCount);
        const kpiMet =
          requiredTemplatesCount > 0
            ? requiredCompletedCount >= requiredTemplatesCount
            : completedCount > 0;

        return {
          workDate,
          workspaceId,
          workspaceName: ws?.name ?? "Page",
          userId,
          username: user?.username ?? "unknown",
          displayName: user?.displayName ?? "Nhân viên",
          completedTasks: completedCount,
          totalTasks: totalExpected,
          unitsCompleted,
          kpiMet,
          tasks: logs.map((l) => ({
            id: l.id,
            title: l.title,
            platform: l.platform,
            targetCount: l.targetCount,
            completedCount: l.completedCount,
            isRequired: l.isRequired,
            isCompleted: l.isCompleted,
            proofUrl: l.proofUrl,
            note: l.note,
            completedAt: l.completedAt,
          })),
        };
      });

    // Aggregate per staff member purely by Task
    const staffSummaryMap = new Map<
      string,
      {
        userId: string;
        username: string;
        displayName: string;
        role: string;
        activeDays: Set<string>;
        daysFullKpi: number;
        tasksCompleted: number;
        tasksExpected: number;
        totalUnitsCompleted: number;
        byPlatform: Record<string, number>;
        pagesWorked: Set<string>;
      }
    >();

    for (const r of dailyRecords) {
      const existing = staffSummaryMap.get(r.userId) ?? {
        userId: r.userId,
        username: r.username,
        displayName: r.displayName,
        role: userMap.get(r.userId)?.role ?? "staff",
        activeDays: new Set<string>(),
        daysFullKpi: 0,
        tasksCompleted: 0,
        tasksExpected: 0,
        totalUnitsCompleted: 0,
        byPlatform: { threads: 0, facebook: 0, instagram: 0, tiktok: 0, general: 0 },
        pagesWorked: new Set<string>(),
      };

      if (r.completedTasks > 0) {
        existing.activeDays.add(r.workDate);
      }
      if (r.kpiMet) existing.daysFullKpi += 1;
      existing.tasksCompleted += r.completedTasks;
      existing.tasksExpected += r.totalTasks;
      existing.totalUnitsCompleted += r.unitsCompleted;
      for (const t of r.tasks) {
        if (t.isCompleted) {
          existing.byPlatform[t.platform] =
            (existing.byPlatform[t.platform] ?? 0) +
            Math.max(1, t.completedCount || t.targetCount);
        }
      }
      existing.pagesWorked.add(r.workspaceName);
      staffSummaryMap.set(r.userId, existing);
    }

    const staffSummaries = Array.from(staffSummaryMap.values()).map((s) => ({
      userId: s.userId,
      username: s.username,
      displayName: s.displayName,
      role: s.role,
      activeDays: s.activeDays.size,
      daysFullKpi: s.daysFullKpi,
      tasksCompleted: s.tasksCompleted,
      tasksExpected: s.tasksExpected,
      totalUnitsCompleted: s.totalUnitsCompleted,
      byPlatform: s.byPlatform,
      completionPct:
        s.tasksExpected > 0
          ? Math.round((s.tasksCompleted / s.tasksExpected) * 100)
          : 0,
      pagesWorked: Array.from(s.pagesWorked),
    }));

    return NextResponse.json({
      month,
      startDate,
      endDate,
      isAdmin: ctx.isAdmin,
      staffSummaries,
      dailyRecords,
      availableUsers: ctx.isAdmin
        ? allUsers.filter((u) => u.isActive)
        : allUsers.filter((u) => u.id === ctx.user.id),
      availableWorkspaces: ctx.accessibleWorkspaces.map((w) => ({
        id: w.id,
        name: w.name,
      })),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tải bảng tổng hợp công theo task.",
      },
      { status: 500 }
    );
  }
}
