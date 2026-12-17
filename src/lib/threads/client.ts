import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationCredentials } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";

const THREADS_GRAPH_BASE = "https://graph.threads.net/v1.0";
const THREADS_OAUTH_BASE = "https://threads.net/oauth/authorize";
const THREADS_TOKEN_URL = "https://graph.threads.net/oauth/access_token";
const THREADS_EXCHANGE_URL = "https://graph.threads.net/access_token";

export const REQUIRED_THREADS_SCOPES = [
  "threads_basic",
  "threads_content_publish",
  "threads_manage_insights",
];

export interface MetaAppConfig {
  appId: string;
  appSecret: string;
  redirectUri: string;
}

export class MetaAppNotConfiguredError extends Error {
  readonly code = "META_APP_NOT_CONFIGURED";
  constructor() {
    super(
      "Chưa cấu hình Meta Threads App ID & App Secret. Vui lòng vào Settings → Meta Threads API để thiết lập ứng dụng Meta chính thức."
    );
    this.name = "MetaAppNotConfiguredError";
  }
}

export function getMetaRedirectUri(): string {
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000";
  return (
    process.env.META_THREADS_REDIRECT_URI ||
    `${appUrl}/api/auth/threads/callback`
  );
}

export async function getMetaAppCredentials(
  workspaceId: string
): Promise<MetaAppConfig> {
  let [cred] = await db
    .select()
    .from(integrationCredentials)
    .where(
      and(
        eq(integrationCredentials.workspaceId, workspaceId),
        eq(integrationCredentials.provider, "meta_threads")
      )
    )
    .limit(1);

  if (!cred) {
    [cred] = await db
      .select()
      .from(integrationCredentials)
      .where(eq(integrationCredentials.provider, "meta_threads"))
      .limit(1);
  }

  if (cred) {
    const parsed = JSON.parse(decryptSecret(cred.encryptedPayload)) as {
      appId?: string;
      appSecret?: string;
    };
    if (parsed.appId?.trim() && parsed.appSecret?.trim()) {
      return {
        appId: parsed.appId.trim(),
        appSecret: parsed.appSecret.trim(),
        redirectUri: getMetaRedirectUri(),
      };
    }
  }

  if (
    process.env.META_THREADS_APP_ID?.trim() &&
    process.env.META_THREADS_APP_SECRET?.trim()
  ) {
    return {
      appId: process.env.META_THREADS_APP_ID.trim(),
      appSecret: process.env.META_THREADS_APP_SECRET.trim(),
      redirectUri: getMetaRedirectUri(),
    };
  }

  throw new MetaAppNotConfiguredError();
}

export function buildThreadsAuthorizeUrl(
  config: MetaAppConfig,
  state: string
): string {
  const params = new URLSearchParams({
    client_id: config.appId,
    redirect_uri: config.redirectUri,
    scope: REQUIRED_THREADS_SCOPES.join(","),
    response_type: "code",
    state,
  });
  return `${THREADS_OAUTH_BASE}?${params.toString()}`;
}

export async function exchangeCodeForLongLivedToken(
  config: MetaAppConfig,
  code: string
): Promise<{
  accessToken: string;
  expiresInSeconds: number | null;
  threadsUserId: string;
}> {
  const form = new URLSearchParams({
    client_id: config.appId,
    client_secret: config.appSecret,
    grant_type: "authorization_code",
    redirect_uri: config.redirectUri,
    code,
  });

  const shortRes = await fetch(THREADS_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });

  if (!shortRes.ok) {
    const errText = await shortRes.text();
    throw new Error(
      `Meta OAuth token exchange failed (HTTP ${shortRes.status}): ${errText.slice(0, 260)}`
    );
  }

  const shortJson = (await shortRes.json()) as {
    access_token: string;
    user_id: string | number;
  };

  // Upgrade to 60-day long-lived token
  const longParams = new URLSearchParams({
    grant_type: "th_exchange_token",
    client_secret: config.appSecret,
    access_token: shortJson.access_token,
  });
  const longRes = await fetch(
    `${THREADS_EXCHANGE_URL}?${longParams.toString()}`
  );
  if (longRes.ok) {
    const longJson = (await longRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (longJson.access_token) {
      return {
        accessToken: longJson.access_token,
        expiresInSeconds: longJson.expires_in ?? 5184000,
        threadsUserId: String(shortJson.user_id),
      };
    }
  }

  return {
    accessToken: shortJson.access_token,
    expiresInSeconds: 3600,
    threadsUserId: String(shortJson.user_id),
  };
}

export async function fetchThreadsProfile(accessToken: string): Promise<{
  id: string;
  username: string;
  name?: string;
  threads_profile_picture_url?: string;
}> {
  const params = new URLSearchParams({
    fields: "id,username,name,threads_profile_picture_url",
    access_token: accessToken,
  });
  const res = await fetch(`${THREADS_GRAPH_BASE}/me?${params.toString()}`);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Không thể lấy thông tin hồ sơ Threads (HTTP ${res.status}): ${errText.slice(0, 200)}`
    );
  }
  return (await res.json()) as {
    id: string;
    username: string;
    name?: string;
    threads_profile_picture_url?: string;
  };
}

export interface PublishSegmentInput {
  id: string;
  body: string;
  mediaType: "none" | "image" | "video";
  mediaUrl: string | null;
}

export interface PublishSegmentOutcome {
  segmentId: string;
  containerId: string;
  mediaId: string;
}

async function createThreadsContainer(
  accessToken: string,
  threadsUserId: string,
  seg: PublishSegmentInput,
  replyToId?: string
): Promise<string> {
  const params = new URLSearchParams({
    text: seg.body,
    access_token: accessToken,
  });

  if (seg.mediaType === "image" && seg.mediaUrl) {
    params.set("media_type", "IMAGE");
    params.set("image_url", seg.mediaUrl);
  } else if (seg.mediaType === "video" && seg.mediaUrl) {
    params.set("media_type", "VIDEO");
    params.set("video_url", seg.mediaUrl);
  } else {
    params.set("media_type", "TEXT");
  }

  if (replyToId) {
    params.set("reply_to_id", replyToId);
  }

  const res = await fetch(
    `${THREADS_GRAPH_BASE}/${encodeURIComponent(threadsUserId)}/threads`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: AbortSignal.timeout(12000),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Meta Threads create container failed (HTTP ${res.status}): ${errText.slice(0, 260)}`
    );
  }

  const json = (await res.json()) as { id?: string };
  if (!json.id) {
    throw new Error("Meta Threads API không trả về container ID.");
  }
  return json.id;
}

async function waitForThreadsContainerReady(
  accessToken: string,
  containerId: string,
  mediaType: "none" | "image" | "video"
): Promise<void> {
  // Meta Threads containers are created asynchronously.
  // For TEXT-only posts, settle briefly and avoid long polling loops that trigger serverless timeouts.
  const isTextOnly = mediaType === "none";
  const initialDelayMs = isTextOnly ? 1000 : 1500;
  const pollIntervalMs = isTextOnly ? 1000 : 1500;
  const maxAttempts = isTextOnly ? 2 : 6;

  await new Promise((r) => setTimeout(r, initialDelayMs));

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const statusUrl = `${THREADS_GRAPH_BASE}/${encodeURIComponent(containerId)}?fields=status,error_message&access_token=${encodeURIComponent(accessToken)}`;
      const res = await fetch(statusUrl, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        // Meta may not support status lookup for certain text containers; proceed directly to publish retry loop.
        return;
      }
      const json = (await res.json()) as {
        status?: string;
        error_message?: string;
      };
      if (
        !json.status ||
        json.status === "FINISHED" ||
        json.status === "PUBLISHED"
      ) {
        return;
      }
      if (json.status === "ERROR" || json.status === "EXPIRED") {
        throw new Error(
          `Meta Threads container lỗi (${json.status}): ${json.error_message || "Không xác định"}`
        );
      }
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.startsWith("Meta Threads container lỗi")
      ) {
        throw err;
      }
      return;
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }
  }
}

async function publishThreadsContainer(
  accessToken: string,
  threadsUserId: string,
  creationId: string
): Promise<string> {
  let lastError = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const params = new URLSearchParams({
      creation_id: creationId,
      access_token: accessToken,
    });
    const res = await fetch(
      `${THREADS_GRAPH_BASE}/${encodeURIComponent(threadsUserId)}/threads_publish`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
        signal: AbortSignal.timeout(12000),
      }
    );

    if (res.ok) {
      const json = (await res.json()) as { id?: string };
      if (!json.id) {
        throw new Error(
          "Meta Threads API không trả về media ID sau khi xuất bản."
        );
      }
      return json.id;
    }

    const errText = await res.text();
    lastError = `Meta Threads publish failed (HTTP ${res.status}): ${errText.slice(0, 260)}`;

    // Retry specifically on Meta eventual-consistency race condition (4279009 / Media Not Found)
    if (
      attempt < 3 &&
      (errText.includes("4279009") ||
        errText.includes("cannot be found") ||
        errText.includes("not ready"))
    ) {
      await new Promise((r) => setTimeout(r, attempt * 1200));
      continue;
    }
    throw new Error(lastError);
  }
  throw new Error(lastError);
}

export async function publishThreadsSequence(
  accessToken: string,
  threadsUserId: string,
  segments: PublishSegmentInput[]
): Promise<{
  rootPostId: string;
  permalink: string | null;
  outcomes: PublishSegmentOutcome[];
}> {
  const outcomes: PublishSegmentOutcome[] = [];
  let previousMediaId: string | undefined;

  for (const seg of segments) {
    const containerId = await createThreadsContainer(
      accessToken,
      threadsUserId,
      seg,
      previousMediaId
    );
    await waitForThreadsContainerReady(accessToken, containerId, seg.mediaType);
    const mediaId = await publishThreadsContainer(
      accessToken,
      threadsUserId,
      containerId
    );
    outcomes.push({ segmentId: seg.id, containerId, mediaId });
    previousMediaId = mediaId;
    if (segments.length > 1) {
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  const rootPostId = outcomes[0].mediaId;
  let permalink: string | null = null;
  try {
    const permRes = await fetch(
      `${THREADS_GRAPH_BASE}/${encodeURIComponent(rootPostId)}?fields=id,permalink&access_token=${encodeURIComponent(accessToken)}`
    );
    if (permRes.ok) {
      const permJson = (await permRes.json()) as { permalink?: string };
      permalink = permJson.permalink ?? null;
    }
  } catch {
    permalink = null;
  }

  return { rootPostId, permalink, outcomes };
}

export async function fetchThreadsMediaInsights(
  accessToken: string,
  mediaId: string
): Promise<{
  views: number | null;
  likes: number | null;
  replies: number | null;
  reposts: number | null;
  quotes: number | null;
  rawSource: Record<string, unknown>;
}> {
  const url = `${THREADS_GRAPH_BASE}/${encodeURIComponent(mediaId)}/insights?metric=views,likes,replies,reposts,quotes&access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetch(url);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Threads Insights API lỗi (HTTP ${res.status}): ${errText.slice(0, 220)}`
    );
  }
  const json = (await res.json()) as {
    data?: Array<{ name: string; values?: Array<{ value?: number }> }>;
  };

  const metrics: Record<string, number | null> = {
    views: null,
    likes: null,
    replies: null,
    reposts: null,
    quotes: null,
  };

  for (const entry of json.data ?? []) {
    if (entry.name in metrics) {
      const val = entry.values?.[0]?.value;
      if (typeof val === "number") {
        metrics[entry.name] = val;
      }
    }
  }

  return {
    views: metrics.views,
    likes: metrics.likes,
    replies: metrics.replies,
    reposts: metrics.reposts,
    quotes: metrics.quotes,
    rawSource: json as Record<string, unknown>,
  };
}
