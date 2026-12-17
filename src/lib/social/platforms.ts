export type ContentPlatform = "threads" | "facebook" | "instagram" | "tiktok";
export type TaskPlatform = ContentPlatform | "general";

export interface PlatformMeta {
  id: ContentPlatform;
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
  maxChars: number;
  requiresMediaForApi: boolean;
  defaultFormat: string;
  formats: Array<{ value: string; label: string }>;
}

export const PLATFORMS: Record<ContentPlatform, PlatformMeta> = {
  threads: {
    id: "threads",
    label: "Threads",
    shortLabel: "Threads",
    badgeClass: "bg-zinc-900 text-white border-zinc-900",
    dotClass: "bg-zinc-900",
    maxChars: 500,
    requiresMediaForApi: false,
    defaultFormat: "post",
    formats: [
      { value: "post", label: "Bài đơn (Single)" },
      { value: "thread_chain", label: "Chuỗi Thread" },
      { value: "photo", label: "Ảnh + Text" },
      { value: "video", label: "Video + Text" },
    ],
  },
  facebook: {
    id: "facebook",
    label: "Facebook Page",
    shortLabel: "Facebook",
    badgeClass: "bg-blue-600 text-white border-blue-600",
    dotClass: "bg-blue-600",
    maxChars: 5000,
    requiresMediaForApi: false,
    defaultFormat: "post",
    formats: [
      { value: "post", label: "Status / Bài viết" },
      { value: "photo", label: "Bài ảnh (Photo)" },
      { value: "reel", label: "Facebook Reels" },
      { value: "video", label: "Video dài" },
    ],
  },
  instagram: {
    id: "instagram",
    label: "Instagram",
    shortLabel: "Instagram",
    badgeClass: "bg-pink-600 text-white border-pink-600",
    dotClass: "bg-pink-600",
    maxChars: 2200,
    requiresMediaForApi: true,
    defaultFormat: "photo",
    formats: [
      { value: "photo", label: "Ảnh Feed (Photo)" },
      { value: "carousel", label: "Carousel nhiều ảnh" },
      { value: "reel", label: "Instagram Reels" },
    ],
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    shortLabel: "TikTok",
    badgeClass: "bg-teal-700 text-white border-teal-700",
    dotClass: "bg-teal-700",
    maxChars: 2200,
    requiresMediaForApi: true,
    defaultFormat: "video",
    formats: [
      { value: "video", label: "Video ngắn TikTok" },
      { value: "photo", label: "Photo Mode / Slide" },
    ],
  },
};

export const PLATFORM_LIST: PlatformMeta[] = [
  PLATFORMS.threads,
  PLATFORMS.facebook,
  PLATFORMS.instagram,
  PLATFORMS.tiktok,
];

export const TASK_PLATFORM_LABELS: Record<TaskPlatform, string> = {
  general: "Chung / Vận hành",
  threads: "Threads",
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
};

export function getPlatformMeta(platform?: string | null): PlatformMeta {
  if (platform && platform in PLATFORMS) {
    return PLATFORMS[platform as ContentPlatform];
  }
  return PLATFORMS.threads;
}
