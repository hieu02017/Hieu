-- ThreadsFlow AI - Migration 0003: Multi-Platform (FB/IG/TikTok/Threads) & Daily Page Task Timesheet
-- Safe, idempotent migration: preserves all existing data.

-- 1. Social Accounts table (Facebook Page, Instagram Business, TikTok official API accounts)
CREATE TABLE IF NOT EXISTS social_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('facebook', 'instagram', 'tiktok')),
  account_name TEXT NOT NULL,
  external_account_id TEXT NOT NULL,
  access_token_encrypted TEXT NOT NULL,
  token_hint TEXT NOT NULL DEFAULT '',
  token_expires_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'connected',
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS social_accounts_workspace_platform_ext_idx
  ON social_accounts(workspace_id, platform, external_account_id);

CREATE INDEX IF NOT EXISTS idx_social_accounts_workspace_platform
  ON social_accounts(workspace_id, platform);

-- 2. Extend content_posts for Multi-Platform scheduling & publishing
ALTER TABLE content_posts
  ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'threads';

ALTER TABLE content_posts
  ADD COLUMN IF NOT EXISTS content_format TEXT NOT NULL DEFAULT 'post';

ALTER TABLE content_posts
  ADD COLUMN IF NOT EXISTS social_account_id UUID REFERENCES social_accounts(id) ON DELETE SET NULL;

ALTER TABLE content_posts
  ADD COLUMN IF NOT EXISTS external_post_id TEXT;

ALTER TABLE content_posts
  ADD COLUMN IF NOT EXISTS external_permalink TEXT;

CREATE INDEX IF NOT EXISTS idx_content_posts_workspace_platform
  ON content_posts(workspace_id, platform);

-- 3. Daily Page Task Templates (Admin sets recurring tasks per Page)
CREATE TABLE IF NOT EXISTS page_task_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'general',
  target_count INTEGER NOT NULL DEFAULT 1,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_page_task_templates_workspace
  ON page_task_templates(workspace_id, is_active, sort_order);

-- 4. Daily Attendance (Check-in / Check-out per Staff per Page per Date)
CREATE TABLE IF NOT EXISTS daily_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  checked_in_at TIMESTAMPTZ,
  checked_out_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'working',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS daily_attendance_ws_user_date_idx
  ON daily_attendance(workspace_id, user_id, work_date);

CREATE INDEX IF NOT EXISTS idx_daily_attendance_date
  ON daily_attendance(work_date, user_id);

-- 5. Daily Task Logs (Task completion records per Staff per Page per Date)
CREATE TABLE IF NOT EXISTS daily_task_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  template_id UUID REFERENCES page_task_templates(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'general',
  target_count INTEGER NOT NULL DEFAULT 1,
  completed_count INTEGER NOT NULL DEFAULT 0,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  proof_url TEXT,
  note TEXT NOT NULL DEFAULT '',
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_task_logs_ws_date_user
  ON daily_task_logs(workspace_id, work_date, user_id);

CREATE INDEX IF NOT EXISTS idx_daily_task_logs_user_date
  ON daily_task_logs(user_id, work_date);
