const META_GRAPH_BASE = "https://graph.facebook.com/v21.0";
const TIKTOK_API_BASE = "https://open.tiktokapis.com/v2";

export interface SocialPublishInput {
  text: string;
  mediaType: "none" | "image" | "video";
  mediaUrl: string | null;
  contentFormat?: string;
}

export interface SocialPublishResult {
  externalPostId: string;
  permalink: string | null;
}

export async function verifySocialAccountToken(params: {
  platform: "facebook" | "instagram" | "tiktok";
  externalAccountId: string;
  accessToken: string;
}): Promise<{ ok: boolean; verifiedName?: string; error?: string }> {
  try {
    if (params.platform === "facebook") {
      const url = `${META_GRAPH_BASE}/${encodeURIComponent(params.externalAccountId)}?fields=id,name&access_token=${encodeURIComponent(params.accessToken)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      const json = (await res.json()) as {
        id?: string;
        name?: string;
        error?: { message?: string };
      };
      if (!res.ok || !json.id) {
        return {
          ok: false,
          error:
            json.error?.message ||
            `Meta Graph API lỗi (HTTP ${res.status}). Kiểm tra Page ID và Page Access Token.`,
        };
      }
      return { ok: true, verifiedName: json.name };
    }

    if (params.platform === "instagram") {
      const url = `${META_GRAPH_BASE}/${encodeURIComponent(params.externalAccountId)}?fields=id,username&access_token=${encodeURIComponent(params.accessToken)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      const json = (await res.json()) as {
        id?: string;
        username?: string;
        error?: { message?: string };
      };
      if (!res.ok || !json.id) {
        return {
          ok: false,
          error:
            json.error?.message ||
            `Instagram Graph API lỗi (HTTP ${res.status}). Kiểm tra IG User ID và Access Token.`,
        };
      }
      return { ok: true, verifiedName: json.username };
    }

    // TikTok official API v2
    const res = await fetch(
      `${TIKTOK_API_BASE}/user/info/?fields=open_id,display_name`,
      {
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
        },
        signal: AbortSignal.timeout(10000),
      }
    );
    const json = (await res.json()) as {
      data?: { user?: { display_name?: string; open_id?: string } };
      error?: { code?: string; message?: string };
    };
    if (!res.ok || (json.error?.code && json.error.code !== "ok")) {
      return {
        ok: false,
        error:
          json.error?.message ||
          `TikTok API lỗi (HTTP ${res.status}). Kiểm tra OAuth Access Token và quyền user.info.basic / video.publish.`,
      };
    }
    return {
      ok: true,
      verifiedName: json.data?.user?.display_name,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Không thể kết nối tới API nền tảng.",
    };
  }
}

export async function publishFacebookPagePost(
  pageId: string,
  accessToken: string,
  input: SocialPublishInput
): Promise<SocialPublishResult> {
  if (input.mediaType === "image" && input.mediaUrl) {
    const body = new URLSearchParams({
      url: input.mediaUrl,
      caption: input.text,
      access_token: accessToken,
    });
    const res = await fetch(
      `${META_GRAPH_BASE}/${encodeURIComponent(pageId)}/photos`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        signal: AbortSignal.timeout(20000),
      }
    );
    const json = (await res.json()) as {
      id?: string;
      post_id?: string;
      error?: { message?: string };
    };
    if (!res.ok || (!json.post_id && !json.id)) {
      throw new Error(
        `Facebook Photo API lỗi (HTTP ${res.status}): ${json.error?.message || "Không thể đăng ảnh lên Facebook Page."}`
      );
    }
    const postId = json.post_id || json.id!;
    return {
      externalPostId: postId,
      permalink: `https://www.facebook.com/${postId}`,
    };
  }

  if (input.mediaType === "video" && input.mediaUrl) {
    const body = new URLSearchParams({
      file_url: input.mediaUrl,
      description: input.text,
      access_token: accessToken,
    });
    const res = await fetch(
      `${META_GRAPH_BASE}/${encodeURIComponent(pageId)}/videos`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        signal: AbortSignal.timeout(30000),
      }
    );
    const json = (await res.json()) as {
      id?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.id) {
      throw new Error(
        `Facebook Video API lỗi (HTTP ${res.status}): ${json.error?.message || "Không thể đăng video lên Facebook Page."}`
      );
    }
    return {
      externalPostId: json.id,
      permalink: `https://www.facebook.com/${pageId}/videos/${json.id}`,
    };
  }

  // Standard Facebook Page feed post
  const body = new URLSearchParams({
    message: input.text,
    access_token: accessToken,
  });
  const res = await fetch(
    `${META_GRAPH_BASE}/${encodeURIComponent(pageId)}/feed`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(15000),
    }
  );
  const json = (await res.json()) as {
    id?: string;
    error?: { message?: string };
  };
  if (!res.ok || !json.id) {
    throw new Error(
      `Facebook Graph API lỗi (HTTP ${res.status}): ${json.error?.message || "Không thể đăng bài lên Facebook Page."}`
    );
  }
  return {
    externalPostId: json.id,
    permalink: `https://www.facebook.com/${json.id}`,
  };
}

export async function publishInstagramPost(
  igUserId: string,
  accessToken: string,
  input: SocialPublishInput
): Promise<SocialPublishResult> {
  if (!input.mediaUrl || input.mediaType === "none") {
    throw new Error(
      "Instagram Graph API bắt buộc bài viết phải có link Ảnh (image) hoặc Video (video/Reels) công khai. Hãy gắn link media vào bài hoặc đăng tay rồi bấm Đánh dấu đã đăng."
    );
  }

  const createParams = new URLSearchParams({
    caption: input.text,
    access_token: accessToken,
  });
  if (input.mediaType === "video") {
    createParams.set("media_type", "REELS");
    createParams.set("video_url", input.mediaUrl);
  } else {
    createParams.set("image_url", input.mediaUrl);
  }

  const createRes = await fetch(
    `${META_GRAPH_BASE}/${encodeURIComponent(igUserId)}/media`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: createParams.toString(),
      signal: AbortSignal.timeout(20000),
    }
  );
  const createJson = (await createRes.json()) as {
    id?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !createJson.id) {
    throw new Error(
      `Instagram tạo container lỗi (HTTP ${createRes.status}): ${createJson.error?.message || "Kiểm tra link media công khai và quyền instagram_content_publish."}`
    );
  }

  // Wait for container to settle (video needs slightly longer)
  const containerId = createJson.id;
  const maxPolls = input.mediaType === "video" ? 6 : 2;
  await new Promise((r) => setTimeout(r, input.mediaType === "video" ? 2500 : 1200));
  for (let i = 0; i < maxPolls; i++) {
    const statusRes = await fetch(
      `${META_GRAPH_BASE}/${encodeURIComponent(containerId)}?fields=status_code&access_token=${encodeURIComponent(accessToken)}`,
      { signal: AbortSignal.timeout(8000) }
    ).catch(() => null);
    if (statusRes?.ok) {
      const st = (await statusRes.json()) as { status_code?: string };
      if (st.status_code === "FINISHED" || st.status_code === "PUBLISHED") break;
      if (st.status_code === "ERROR") {
        throw new Error("Instagram báo lỗi khi xử lý file ảnh/video (status ERROR).");
      }
    }
    if (i < maxPolls - 1) {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  const pubParams = new URLSearchParams({
    creation_id: containerId,
    access_token: accessToken,
  });
  const pubRes = await fetch(
    `${META_GRAPH_BASE}/${encodeURIComponent(igUserId)}/media_publish`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: pubParams.toString(),
      signal: AbortSignal.timeout(15000),
    }
  );
  const pubJson = (await pubRes.json()) as {
    id?: string;
    error?: { message?: string };
  };
  if (!pubRes.ok || !pubJson.id) {
    throw new Error(
      `Instagram xuất bản lỗi (HTTP ${pubRes.status}): ${pubJson.error?.message || "Không thể publish lên Instagram."}`
    );
  }

  let permalink: string | null = null;
  try {
    const pRes = await fetch(
      `${META_GRAPH_BASE}/${encodeURIComponent(pubJson.id)}?fields=permalink&access_token=${encodeURIComponent(accessToken)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (pRes.ok) {
      const pJson = (await pRes.json()) as { permalink?: string };
      permalink = pJson.permalink ?? null;
    }
  } catch {
    permalink = null;
  }

  return { externalPostId: pubJson.id, permalink };
}

export async function publishTikTokPost(
  accessToken: string,
  input: SocialPublishInput
): Promise<SocialPublishResult> {
  if (!input.mediaUrl || input.mediaType !== "video") {
    throw new Error(
      "TikTok Content Posting API yêu cầu link Video MP4 công khai (PULL_FROM_URL trên domain đã xác minh với TikTok). Nếu đăng video từ máy tính/điện thoại, hãy copy caption rồi bấm Đánh dấu đã đăng."
    );
  }

  const res = await fetch(`${TIKTOK_API_BASE}/post/publish/video/init/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify({
      post_info: {
        title: input.text.slice(0, 2200),
        privacy_level: "PUBLIC_TO_EVERYONE",
        disable_duet: false,
        disable_comment: false,
        disable_stitch: false,
      },
      source_info: {
        source: "PULL_FROM_URL",
        video_url: input.mediaUrl,
      },
    }),
    signal: AbortSignal.timeout(20000),
  });

  const json = (await res.json()) as {
    data?: { publish_id?: string };
    error?: { code?: string; message?: string };
  };

  if (!res.ok || (json.error?.code && json.error.code !== "ok") || !json.data?.publish_id) {
    throw new Error(
      `TikTok API lỗi (HTTP ${res.status}): ${json.error?.message || "Kiểm tra quyền video.publish và domain URL đã verify trong TikTok Developer Portal."}`
    );
  }

  return {
    externalPostId: json.data.publish_id,
    permalink: null,
  };
}
