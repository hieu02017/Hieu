import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { authErrorResponse, requireAdmin } from "@/lib/auth";
import {
  buildThreadsAuthorizeUrl,
  getMetaAppCredentials,
  MetaAppNotConfiguredError,
} from "@/lib/threads/client";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAdmin();
    const config = await getMetaAppCredentials(ctx.workspace.id);
    const state = crypto.randomBytes(24).toString("hex");
    const authorizeUrl = buildThreadsAuthorizeUrl(config, state);

    const shouldRedirect = request.nextUrl.searchParams.get("redirect") === "1";
    const response = shouldRedirect
      ? NextResponse.redirect(authorizeUrl)
      : NextResponse.json({
          authorizeUrl,
          redirectUri: config.redirectUri,
          workspaceId: ctx.workspace.id,
        });

    response.cookies.set("threads_oauth_state", `${state}:${ctx.workspace.id}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });

    return response;
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    if (error instanceof MetaAppNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 412 }
      );
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể khởi tạo phiên đăng nhập Meta Threads OAuth.",
      },
      { status: 500 }
    );
  }
}
