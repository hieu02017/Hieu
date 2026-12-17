export const THREADS_MAX_CHARS = 500;

const AI_CLICHE_PATTERNS = [
  "trong thời đại 4.0",
  "trong thế giới hiện đại ngày nay",
  "hãy cùng khám phá",
  "không thể phủ nhận rằng",
  "chìa khóa dẫn đến thành công",
  "một hành trình đầy cảm hứng",
  "tóm lại, có thể thấy rằng",
  "bạn đã bao giờ tự hỏi",
  "hãy nhớ rằng",
  "điều quan trọng nhất là",
  "trong cuộc sống hiện đại",
  "phiên bản tốt nhất của chính mình",
  "chạm đến trái tim",
  "lan tỏa năng lượng",
  "hãy bình luận bên dưới",
  "delve into",
  "in today's fast-paced world",
  "game-changer",
  "unlock your full potential",
];

const AI_STRUCTURE_REGEXES: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Công thức AI "Không phải... mà là..."',
    regex: /không phải .{2,45}[.,;]\s*(nhưng )?mà là/i,
  },
  {
    label: 'Lạm dụng dấu gạch ngang dài "—"',
    regex: /—[\s\S]*—/,
  },
];

export interface QualityCheckResult {
  passed: boolean;
  totalChars: number;
  totalWords: number;
  segmentCount: number;
  maxSegmentChars: number;
  overLimitSegments: number[];
  clichesFound: string[];
  hookSummary: {
    firstLine: string;
    charCount: number;
    rating: "strong" | "ok" | "weak";
    tip: string;
  };
  duplicateCheck: {
    maxSimilarityPct: number;
    warning: boolean;
    similarPostTitle: string | null;
  };
  warnings: string[];
}

function tokenizeBigrams(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const grams = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    grams.add(words[i]);
    if (i < words.length - 1) {
      grams.add(`${words[i]}_${words[i + 1]}`);
    }
  }
  return grams;
}

export function computeTextSimilarityPct(a: string, b: string): number {
  const setA = tokenizeBigrams(a);
  const setB = tokenizeBigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 100);
}

export function analyzePostQuality(
  segments: string[],
  existingPosts: Array<{ id: string; title: string; combinedBody: string }> = [],
  excludePostId?: string
): QualityCheckResult {
  const cleanSegments = segments.map((s) => s.trim());
  const fullText = cleanSegments.join("\n\n");
  const lowerText = fullText.toLowerCase();

  const overLimitSegments: number[] = [];
  let maxSegmentChars = 0;
  cleanSegments.forEach((seg, idx) => {
    if (seg.length > maxSegmentChars) maxSegmentChars = seg.length;
    if (seg.length > THREADS_MAX_CHARS) overLimitSegments.push(idx + 1);
  });

  const totalChars = cleanSegments.reduce((acc, s) => acc + s.length, 0);
  const totalWords = fullText
    .split(/\s+/)
    .filter((w) => w.length > 0).length;

  const clichesFound = [
    ...AI_CLICHE_PATTERNS.filter((phrase) => lowerText.includes(phrase)),
    ...AI_STRUCTURE_REGEXES.filter((r) => r.regex.test(fullText)).map(
      (r) => r.label
    ),
  ];

  // Hook evaluation on first segment's first line
  const firstLine = (cleanSegments[0] ?? "").split(/\n+/)[0]?.trim() ?? "";
  let hookRating: "strong" | "ok" | "weak" = "ok";
  let hookTip = "Câu mở đầu gọn gàng, rõ ý.";
  if (firstLine.length === 0) {
    hookRating = "weak";
    hookTip = "Thiếu nội dung mở đầu.";
  } else if (firstLine.length > 150) {
    hookRating = "weak";
    hookTip =
      "Câu mở đầu hơi dài (>150 ký tự). Nên tách dòng ngắn để người đọc dừng lướt trên mobile.";
  } else if (
    firstLine.length >= 25 &&
    firstLine.length <= 125 &&
    (/[?!.:—…]/.test(firstLine) || cleanSegments[0].includes("\n"))
  ) {
    hookRating = "strong";
    hookTip = "Hook ngắn gọn, có điểm dừng nhịp tốt cho feed Threads.";
  }

  // Deduplication similarity against existing workspace posts
  let maxSimilarityPct = 0;
  let similarPostTitle: string | null = null;
  for (const existing of existingPosts) {
    if (excludePostId && existing.id === excludePostId) continue;
    const sim = computeTextSimilarityPct(fullText, existing.combinedBody);
    if (sim > maxSimilarityPct) {
      maxSimilarityPct = sim;
      similarPostTitle = existing.title || existing.combinedBody.slice(0, 50);
    }
  }

  const warnings: string[] = [];
  if (overLimitSegments.length > 0) {
    warnings.push(
      `Phần ${overLimitSegments.join(", ")} vượt giới hạn ${THREADS_MAX_CHARS} ký tự của Meta Threads API.`
    );
  }
  if (clichesFound.length > 0) {
    warnings.push(
      `Phát hiện cụm văn phong AI khuôn mẫu: ${clichesFound.join(", ")}.`
    );
  }
  if (maxSimilarityPct >= 45 && similarPostTitle) {
    warnings.push(
      `Nội dung trùng lặp ${maxSimilarityPct}% với bài đã có ("${similarPostTitle}").`
    );
  }
  if (cleanSegments.some((s) => s.length === 0)) {
    warnings.push("Có phần trong chuỗi Thread đang để trống.");
  }

  return {
    passed: warnings.length === 0,
    totalChars,
    totalWords,
    segmentCount: cleanSegments.length,
    maxSegmentChars,
    overLimitSegments,
    clichesFound,
    hookSummary: {
      firstLine,
      charCount: firstLine.length,
      rating: hookRating,
      tip: hookTip,
    },
    duplicateCheck: {
      maxSimilarityPct,
      warning: maxSimilarityPct >= 45,
      similarPostTitle: maxSimilarityPct >= 25 ? similarPostTitle : null,
    },
    warnings,
  };
}
