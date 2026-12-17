import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, getOrCreateDefaultWorkspace } from "@/db";
import {
  users,
  userSessions,
  workspaceMembers,
  workspaces,
  type User,
  type Workspace,
} from "@/db/schema";

export const SESSION_COOKIE_NAME = "threadsflow_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export class AuthError extends Error {
  readonly statusCode: number;
  readonly code: string;
  constructor(message: string, statusCode = 401, code = "UNAUTHORIZED") {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function hasAnyUsers(): Promise<boolean> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users);
  return (rows[0]?.count ?? 0) > 0;
}

export async function createSessionRecord(
  userId: string,
  activeWorkspaceId: string | null
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(userSessions).values({
    userId,
    tokenHash,
    activeWorkspaceId,
    expiresAt,
  });

  return { rawToken, expiresAt };
}

export function attachSessionCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date
) {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export interface AuthContext {
  user: Pick<User, "id" | "username" | "displayName" | "role" | "isActive">;
  sessionId: string;
  isAdmin: boolean;
  canPublish: boolean;
  workspace: Workspace;
  accessibleWorkspaces: Array<Workspace & { canPublish: boolean }>;
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const sessionRows = await db
    .select({
      sessionId: userSessions.id,
      activeWorkspaceId: userSessions.activeWorkspaceId,
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      role: users.role,
      isActive: users.isActive,
    })
    .from(userSessions)
    .innerJoin(users, eq(userSessions.userId, users.id))
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        gt(userSessions.expiresAt, now)
      )
    )
    .limit(1);

  const row = sessionRows[0];
  if (!row || !row.isActive) return null;

  const isAdmin = row.role === "admin";
  let accessibleWorkspaces: Array<Workspace & { canPublish: boolean }> = [];

  if (isAdmin) {
    let allWs = await db
      .select()
      .from(workspaces)
      .orderBy(asc(workspaces.createdAt));
    if (allWs.length === 0) {
      const created = await getOrCreateDefaultWorkspace();
      allWs = [created];
    }
    accessibleWorkspaces = allWs.map((w) => ({ ...w, canPublish: true }));
  } else {
    const memberships = await db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, row.userId));

    if (memberships.length > 0) {
      const wsIds = memberships.map((m) => m.workspaceId);
      const wsRows = await db
        .select()
        .from(workspaces)
        .where(inArray(workspaces.id, wsIds))
        .orderBy(asc(workspaces.createdAt));
      const publishMap = new Map(
        memberships.map((m) => [m.workspaceId, m.canPublish])
      );
      accessibleWorkspaces = wsRows.map((w) => ({
        ...w,
        canPublish: publishMap.get(w.id) ?? false,
      }));
    }
  }

  if (accessibleWorkspaces.length === 0) {
    throw new AuthError(
      "Tài khoản nhân viên chưa được Admin phân quyền vào Page/Workspace nào.",
      403,
      "NO_WORKSPACE_ACCESS"
    );
  }

  const active =
    accessibleWorkspaces.find((w) => w.id === row.activeWorkspaceId) ??
    accessibleWorkspaces[0];

  if (active.id !== row.activeWorkspaceId) {
    await db
      .update(userSessions)
      .set({ activeWorkspaceId: active.id })
      .where(eq(userSessions.id, row.sessionId));
  }

  return {
    user: {
      id: row.userId,
      username: row.username,
      displayName: row.displayName,
      role: row.role,
      isActive: row.isActive,
    },
    sessionId: row.sessionId,
    isAdmin,
    canPublish: isAdmin || active.canPublish,
    workspace: active,
    accessibleWorkspaces,
  };
}

export async function requireAuth(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    throw new AuthError(
      "Phiên đăng nhập hết hạn hoặc chưa đăng nhập.",
      401,
      "UNAUTHORIZED"
    );
  }
  return ctx;
}

export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (!ctx.isAdmin) {
    throw new AuthError(
      "Chỉ tài khoản Admin mới có quyền thực hiện thao tác này.",
      403,
      "FORBIDDEN_ADMIN_ONLY"
    );
  }
  return ctx;
}

export async function requirePublisher(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (!ctx.canPublish) {
    throw new AuthError(
      "Tài khoản của bạn chưa được cấp quyền duyệt hoặc đăng bài trên Page này. Hãy gửi bài sang Pending Approval để Admin duyệt.",
      403,
      "FORBIDDEN_PUBLISH"
    );
  }
  return ctx;
}

export function authErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof AuthError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  return null;
}
