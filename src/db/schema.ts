import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  integer,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const integrationProviderEnum = pgEnum("integration_provider", [
  "openai",
  "anthropic",
  "gemini",
  "custom_openai",
  "meta_threads",
]);

export const integrationStatusEnum = pgEnum("integration_status", [
  "configured",
  "verified",
  "error",
  "disconnected",
]);

export const ideaCategoryEnum = pgEnum("idea_category", [
  "viral",
  "educational",
  "personal_branding",
  "engagement",
  "storytelling",
  "controversial",
  "trend",
]);

export const contentFormatEnum = pgEnum("content_format", [
  "short_post",
  "long_post",
  "thread_chain",
]);

export const ideaStatusEnum = pgEnum("idea_status", [
  "new",
  "saved",
  "scheduled",
  "converted",
  "archived",
]);

export const postTypeEnum = pgEnum("post_type", ["single", "thread_chain"]);

export const postStatusEnum = pgEnum("post_status", [
  "draft",
  "pending_approval",
  "approved",
  "rejected",
  "scheduled",
  "publishing",
  "published",
  "failed",
]);

export const mediaTypeEnum = pgEnum("media_type", ["none", "image", "video"]);

export const jobStatusEnum = pgEnum("job_status", [
  "queued",
  "running",
  "completed",
  "failed",
  "canceled",
]);

export const workspaces = pgTable("workspaces", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().default("Default Studio"),
  niche: text("niche").notNull().default(""),
  targetAudience: text("target_audience").notNull().default(""),
  contentGoals: text("content_goals").notNull().default(""),
  defaultLanguage: text("default_language").notNull().default("vi"),
  timezone: text("timezone").notNull().default("Asia/Ho_Chi_Minh"),
  autoPublishEnabled: boolean("auto_publish_enabled").notNull().default(false),
  autoPublishDailyLimit: integer("auto_publish_daily_limit").notNull().default(3),
  autoPublishWindowStart: text("auto_publish_window_start").notNull().default("08:00"),
  autoPublishWindowEnd: text("auto_publish_window_end").notNull().default("22:00"),
  requireApprovalForAi: boolean("require_approval_for_ai").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const integrationCredentials = pgTable(
  "integration_credentials",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: integrationProviderEnum("provider").notNull(),
    label: text("label").notNull().default(""),
    encryptedPayload: text("encrypted_payload").notNull(),
    keyHint: text("key_hint").notNull().default(""),
    defaultModel: text("default_model"),
    baseUrl: text("base_url"),
    isActive: boolean("is_active").notNull().default(true),
    status: integrationStatusEnum("status").notNull().default("configured"),
    lastError: text("last_error"),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("integration_credentials_workspace_provider_idx").on(
      table.workspaceId,
      table.provider
    ),
  ]
);

export const threadsAccounts = pgTable(
  "threads_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    threadsUserId: text("threads_user_id").notNull(),
    username: text("username").notNull(),
    displayName: text("display_name"),
    avatarUrl: text("avatar_url"),
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    scopes: text("scopes").array().notNull().default([]),
    status: text("status").notNull().default("connected"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("threads_accounts_workspace_user_idx").on(
      table.workspaceId,
      table.threadsUserId
    ),
  ]
);

export const socialAccounts = pgTable(
  "social_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    platform: text("platform")
      .$type<"facebook" | "instagram" | "tiktok">()
      .notNull(),
    accountName: text("account_name").notNull(),
    externalAccountId: text("external_account_id").notNull(),
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    tokenHint: text("token_hint").notNull().default(""),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    status: text("status").notNull().default("connected"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("social_accounts_workspace_platform_ext_idx").on(
      table.workspaceId,
      table.platform,
      table.externalAccountId
    ),
    index("idx_social_accounts_workspace_platform").on(
      table.workspaceId,
      table.platform
    ),
  ]
);

export const brandVoices = pgTable("brand_voices", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  toneTags: text("tone_tags").array().notNull().default([]),
  vocabularyDos: text("vocabulary_dos").array().notNull().default([]),
  vocabularyDonts: text("vocabulary_donts").array().notNull().default([]),
  sentenceRhythm: text("sentence_rhythm").notNull().default(""),
  hookStyle: text("hook_style").notNull().default(""),
  emojiPolicy: text("emoji_policy").notNull().default("minimal"),
  samplePosts: jsonb("sample_posts").$type<string[]>().notNull().default([]),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contentPillars = pgTable("content_pillars", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  targetRatioPct: integer("target_ratio_pct").notNull().default(20),
  colorToken: text("color_token").notNull().default("slate"),
  keywords: text("keywords").array().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contentIdeas = pgTable(
  "content_ideas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    pillarId: uuid("pillar_id").references(() => contentPillars.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    category: ideaCategoryEnum("category").notNull(),
    insight: text("insight").notNull(),
    targetAudience: text("target_audience").notNull(),
    angle: text("angle").notNull(),
    suggestedHook: text("suggested_hook").notNull(),
    goal: text("goal").notNull(),
    format: contentFormatEnum("format").notNull().default("short_post"),
    scoreNovelty: integer("score_novelty").notNull().default(0),
    scoreEngagement: integer("score_engagement").notNull().default(0),
    scoreBrandFit: integer("score_brand_fit").notNull().default(0),
    scoreShareability: integer("score_shareability").notNull().default(0),
    scoreOverall: integer("score_overall").notNull().default(0),
    sourceContext: text("source_context"),
    scheduledDate: date("scheduled_date"),
    status: ideaStatusEnum("status").notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_content_ideas_workspace_status").on(table.workspaceId, table.status),
    index("idx_content_ideas_scheduled_date").on(table.workspaceId, table.scheduledDate),
  ]
);

export const contentPosts = pgTable(
  "content_posts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    ideaId: uuid("idea_id").references(() => contentIdeas.id, {
      onDelete: "set null",
    }),
    brandVoiceId: uuid("brand_voice_id").references(() => brandVoices.id, {
      onDelete: "set null",
    }),
    pillarId: uuid("pillar_id").references(() => contentPillars.id, {
      onDelete: "set null",
    }),
    threadsAccountId: uuid("threads_account_id").references(
      () => threadsAccounts.id,
      { onDelete: "set null" }
    ),
    socialAccountId: uuid("social_account_id").references(
      () => socialAccounts.id,
      { onDelete: "set null" }
    ),
    platform: text("platform")
      .$type<"threads" | "facebook" | "instagram" | "tiktok">()
      .notNull()
      .default("threads"),
    contentFormat: text("content_format").notNull().default("post"),
    title: text("title").notNull().default(""),
    postType: postTypeEnum("post_type").notNull().default("single"),
    category: ideaCategoryEnum("category"),
    status: postStatusEnum("status").notNull().default("draft"),
    sourcePrompt: text("source_prompt"),
    qualityChecks: jsonb("quality_checks")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    rejectionNote: text("rejection_note"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    threadsPostId: text("threads_post_id"),
    threadsPermalink: text("threads_permalink"),
    externalPostId: text("external_post_id"),
    externalPermalink: text("external_permalink"),
    failureReason: text("failure_reason"),
    createdByAi: boolean("created_by_ai").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_content_posts_workspace_status").on(table.workspaceId, table.status),
    index("idx_content_posts_scheduled_at").on(table.workspaceId, table.scheduledAt),
    index("idx_content_posts_workspace_platform").on(table.workspaceId, table.platform),
  ]
);

export const postSegments = pgTable(
  "post_segments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => contentPosts.id, { onDelete: "cascade" }),
    orderIndex: integer("order_index").notNull().default(0),
    body: text("body").notNull(),
    charCount: integer("char_count").notNull().default(0),
    mediaType: mediaTypeEnum("media_type").notNull().default("none"),
    mediaUrl: text("media_url"),
    threadsContainerId: text("threads_container_id"),
    threadsMediaId: text("threads_media_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_post_segments_post_order").on(table.postId, table.orderIndex),
  ]
);

export const publishJobs = pgTable(
  "publish_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => contentPosts.id, { onDelete: "cascade" }),
    runAt: timestamp("run_at", { withTimezone: true }).notNull(),
    status: jobStatusEnum("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    lastError: text("last_error"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_publish_jobs_status_run_at").on(table.status, table.runAt),
  ]
);

export const postAnalyticsSnapshots = pgTable(
  "post_analytics_snapshots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => contentPosts.id, { onDelete: "cascade" }),
    views: integer("views"),
    likes: integer("likes"),
    replies: integer("replies"),
    reposts: integer("reposts"),
    quotes: integer("quotes"),
    rawSource: jsonb("raw_source").$type<Record<string, unknown>>(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_analytics_post_fetched").on(table.postId, table.fetchedAt),
  ]
);

export const activityLogs = pgTable(
  "activity_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_activity_logs_workspace_created").on(
      table.workspaceId,
      table.createdAt
    ),
  ]
);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<"admin" | "staff">().notNull().default("staff"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    canPublish: boolean("can_publish").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspace_members_workspace_user_idx").on(
      table.workspaceId,
      table.userId
    ),
    index("idx_workspace_members_user").on(table.userId),
  ]
);

export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    activeWorkspaceId: uuid("active_workspace_id").references(
      () => workspaces.id,
      { onDelete: "set null" }
    ),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_user_sessions_user").on(table.userId),
    index("idx_user_sessions_expires").on(table.expiresAt),
  ]
);

export const pageTaskTemplates = pgTable(
  "page_task_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    platform: text("platform")
      .$type<"threads" | "facebook" | "instagram" | "tiktok" | "general">()
      .notNull()
      .default("general"),
    targetCount: integer("target_count").notNull().default(1),
    isRequired: boolean("is_required").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_page_task_templates_workspace").on(
      table.workspaceId,
      table.isActive,
      table.sortOrder
    ),
  ]
);

export const dailyAttendance = pgTable(
  "daily_attendance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workDate: date("work_date").notNull(),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    checkedOutAt: timestamp("checked_out_at", { withTimezone: true }),
    status: text("status")
      .$type<"working" | "completed" | "leave">()
      .notNull()
      .default("working"),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("daily_attendance_ws_user_date_idx").on(
      table.workspaceId,
      table.userId,
      table.workDate
    ),
    index("idx_daily_attendance_date").on(table.workDate, table.userId),
  ]
);

export const dailyTaskLogs = pgTable(
  "daily_task_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workDate: date("work_date").notNull(),
    templateId: uuid("template_id").references(() => pageTaskTemplates.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    platform: text("platform")
      .$type<"threads" | "facebook" | "instagram" | "tiktok" | "general">()
      .notNull()
      .default("general"),
    targetCount: integer("target_count").notNull().default(1),
    completedCount: integer("completed_count").notNull().default(0),
    isRequired: boolean("is_required").notNull().default(true),
    isCompleted: boolean("is_completed").notNull().default(false),
    proofUrl: text("proof_url"),
    note: text("note").notNull().default(""),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_daily_task_logs_ws_date_user").on(
      table.workspaceId,
      table.workDate,
      table.userId
    ),
    index("idx_daily_task_logs_user_date").on(table.userId, table.workDate),
  ]
);

export type Workspace = typeof workspaces.$inferSelect;
export type IntegrationCredential = typeof integrationCredentials.$inferSelect;
export type ThreadsAccount = typeof threadsAccounts.$inferSelect;
export type SocialAccount = typeof socialAccounts.$inferSelect;
export type BrandVoice = typeof brandVoices.$inferSelect;
export type ContentPillar = typeof contentPillars.$inferSelect;
export type ContentIdea = typeof contentIdeas.$inferSelect;
export type ContentPost = typeof contentPosts.$inferSelect;
export type PostSegment = typeof postSegments.$inferSelect;
export type PublishJob = typeof publishJobs.$inferSelect;
export type PostAnalyticsSnapshot = typeof postAnalyticsSnapshots.$inferSelect;
export type ActivityLog = typeof activityLogs.$inferSelect;
export type User = typeof users.$inferSelect;
export type WorkspaceMember = typeof workspaceMembers.$inferSelect;
export type UserSession = typeof userSessions.$inferSelect;
export type PageTaskTemplate = typeof pageTaskTemplates.$inferSelect;
export type DailyAttendance = typeof dailyAttendance.$inferSelect;
export type DailyTaskLog = typeof dailyTaskLogs.$inferSelect;
