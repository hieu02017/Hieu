export interface TrendSignal {
  title: string;
  source: string;
  publishedAt: string | null;
}

/**
 * Fetches legal public RSS headlines (Google News RSS) for a topic/niche.
 * Gracefully degrades to an empty list if outbound network is restricted.
 */
export async function fetchLegalTrendSignals(
  query: string,
  language: string = "vi"
): Promise<{ signals: TrendSignal[]; note: string }> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return {
      signals: [],
      note: "Chưa có từ khóa lĩnh vực để truy vấn nguồn xu hướng công khai.",
    };
  }

  const localeParams =
    language === "en"
      ? "hl=en-US&gl=US&ceid=US:en"
      : "hl=vi&gl=VN&ceid=VN:vi";
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&${localeParams}`;

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "ThreadsFlowAI-TrendReader/1.0 (+public-rss)",
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return {
        signals: [],
        note: `Nguồn RSS công khai trả về HTTP ${res.status}. Tiếp tục tạo ý tưởng từ ngữ cảnh thương hiệu.`,
      };
    }

    const xml = await res.text();
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
    const signals: TrendSignal[] = [];

    for (const itemXml of itemMatches.slice(0, 6)) {
      const titleMatch = itemXml.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
      const sourceMatch = itemXml.match(/<source[^>]*>([\s\S]*?)<\/source>/);
      const pubDateMatch = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      if (titleMatch?.[1]) {
        const cleanedTitle = titleMatch[1]
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .trim();
        signals.push({
          title: cleanedTitle,
          source: sourceMatch?.[1]?.trim() || "Public RSS",
          publishedAt: pubDateMatch?.[1]?.trim() || null,
        });
      }
    }

    return {
      signals,
      note:
        signals.length > 0
          ? `Đã tổng hợp ${signals.length} tín hiệu chủ đề hợp pháp từ Google News RSS.`
          : "Không tìm thấy bài viết RSS mới cho từ khóa này.",
    };
  } catch {
    return {
      signals: [],
      note: "Không thể truy cập RSS công khai từ môi trường hiện tại — sử dụng ngữ cảnh Workspace.",
    };
  }
}
