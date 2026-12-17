import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userSessions } from "@/db/schema";
import { clearSessionCookie, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function POST() {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      const tokenHash = crypto
        .createHash("sha256")
        .update(rawToken)
        .digest("hex");
      await db
        .delete(userSessions)
        .where(eq(userSessions.tokenHash, tokenHash));
    }
  } catch {
    // Always clear cookie even if DB deletion fails
  }

  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
