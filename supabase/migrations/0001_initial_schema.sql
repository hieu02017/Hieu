-- ThreadsFlow AI — Initial PostgreSQL / Supabase Schema
-- Compatible with PostgreSQL 16+ and Supabase

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enums
DO $$ BEGIN
  CREATE TYPE integration_provider AS ENUM ('openai', 'anthropic', 'gemini', 'custom_openai', 'meta_threads');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE integration_status AS ENUM ('configured', 'verified', 'error', 'disconnected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE idea_category AS ENUM (
    'viral',
    'educational',
    'personal_branding',
    'engagement',
    'storytelling',
    'controversial',
    'trend'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE content_format AS ENUM ('short_post', 'long_post', 'thread_chain');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE idea_status AS ENUM ('new', 'saved', 'scheduled', 'converted', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE post_type AS ENUM ('single', 'thread_chain');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE post_status AS ENUM (
    'draft',
    'pending_approval',
    'approved',
    'rejected',
    'scheduled',
    'publishing',
    'published',
    'failed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE media_type AS ENUM ('none', 'image', 'video');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE job_status AS ENUM ('queued', 'running', 'completed', 'failed', 'canceled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Workspaces
CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'Default Studio',
  niche TEXT NOT NULL DEFAULT '',
  target_audience TEXT NOT NULL DEFAULT '',
  content_goals TEXT NOT NULL DEFAULT '',
  default_language TEXT NOT NULL DEFAULT 'vi',
  timezone TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  auto_publish_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  auto_publish_daily_limit INTEGER NOT NULL DEFAULT 3 CHECK (auto_publish_daily_limit BETWEEN 1 AND 50),
  auto_publish_window_start TEXT NOT NULL DEFAULT '08:00',
  auto_publish_window_end TEXT NOT NULL DEFAULT '22:00',
  require_approval_for_ai BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Encrypted Integration Credentials (Server-side AES-256-GCM)
CREATE TABLE IF NOT EXISTS integration_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  provider integration_provider NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  encrypted_payload TEXT NOT NULL,
  key_hint TEXT NOT NULL DEFAULT '',
  default_model TEXT,
  base_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  status integration_status NOT NULL DEFAULT 'configured',
  last_error TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, provider)
);

-- 3. Connected Official Meta Threads Accounts (OAuth 2.0)
CREATE TABLE IF NOT EXISTS threads_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  threads_user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  access_token_encrypted TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  scopes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'connected',
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, threads_user_id)
);

-- 4. Brand Voices (Module B)
CREATE TABLE IF NOT EXISTS brand_voices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tone_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  vocabulary_dos TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  vocabulary_donts TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  sentence_rhythm TEXT NOT NULL DEFAULT '',
  hook_style TEXT NOT NULL DEFAULT '',
  emoji_policy TEXT NOT NULL DEFAULT 'minimal',
  sample_posts JSONB NOT NULL DEFAULT '[]'::JSONB,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Content Pillars (Module C)
CREATE TABLE IF NOT EXISTS content_pillars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  target_ratio_pct INTEGER NOT NULL DEFAULT 20 CHECK (target_ratio_pct BETWEEN 0 AND 100),
  color_token TEXT NOT NULL DEFAULT 'slate',
  keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Content Ideas (Module A)
CREATE TABLE IF NOT EXISTS content_ideas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  pillar_id UUID REFERENCES content_pillars(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category idea_category NOT NULL,
  insight TEXT NOT NULL,
  target_audience TEXT NOT NULL,
  angle TEXT NOT NULL,
  suggested_hook TEXT NOT NULL,
  goal TEXT NOT NULL,
  format content_format NOT NULL DEFAULT 'short_post',
  score_novelty INTEGER NOT NULL DEFAULT 0 CHECK (score_novelty BETWEEN 0 AND 100),
  score_engagement INTEGER NOT NULL DEFAULT 0 CHECK (score_engagement BETWEEN 0 AND 100),
  score_brand_fit INTEGER NOT NULL DEFAULT 0 CHECK (score_brand_fit BETWEEN 0 AND 100),
  score_shareability INTEGER NOT NULL DEFAULT 0 CHECK (score_shareability BETWEEN 0 AND 100),
  score_overall INTEGER NOT NULL DEFAULT 0 CHECK (score_overall BETWEEN 0 AND 100),
  source_context TEXT,
  scheduled_date DATE,
  status idea_status NOT NULL DEFAULT 'new',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Content Posts (Module B, D, E)
CREATE TABLE IF NOT EXISTS content_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  idea_id UUID REFERENCES content_ideas(id) ON DELETE SET NULL,
  brand_voice_id UUID REFERENCES brand_voices(id) ON DELETE SET NULL,
  pillar_id UUID REFERENCES content_pillars(id) ON DELETE SET NULL,
  threads_account_id UUID REFERENCES threads_accounts(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  post_type post_type NOT NULL DEFAULT 'single',
  category idea_category,
  status post_status NOT NULL DEFAULT 'draft',
  source_prompt TEXT,
  quality_checks JSONB NOT NULL DEFAULT '{}'::JSONB,
  rejection_note TEXT,
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  threads_post_id TEXT,
  threads_permalink TEXT,
  failure_reason TEXT,
  created_by_ai BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Post Segments (Single post or multi-part Thread Chain)
CREATE TABLE IF NOT EXISTS post_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES content_posts(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  char_count INTEGER NOT NULL DEFAULT 0,
  media_type media_type NOT NULL DEFAULT 'none',
  media_url TEXT,
  threads_container_id TEXT,
  threads_media_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Publish Jobs Queue (Module D & E)
CREATE TABLE IF NOT EXISTS publish_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES content_posts(id) ON DELETE CASCADE,
  run_at TIMESTAMPTZ NOT NULL,
  status job_status NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  locked_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Post Analytics Snapshots (Module F — strictly API-sourced, nullable when unavailable)
CREATE TABLE IF NOT EXISTS post_analytics_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES content_posts(id) ON DELETE CASCADE,
  views INTEGER,
  likes INTEGER,
  replies INTEGER,
  reposts INTEGER,
  quotes INTEGER,
  raw_source JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Activity Logs (Audit Trail)
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_content_ideas_workspace_status ON content_ideas(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_content_ideas_scheduled_date ON content_ideas(workspace_id, scheduled_date);
CREATE INDEX IF NOT EXISTS idx_content_posts_workspace_status ON content_posts(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_content_posts_scheduled_at ON content_posts(workspace_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_post_segments_post_order ON post_segments(post_id, order_index);
CREATE INDEX IF NOT EXISTS idx_publish_jobs_status_run_at ON publish_jobs(status, run_at);
CREATE INDEX IF NOT EXISTS idx_analytics_post_fetched ON post_analytics_snapshots(post_id, fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_workspace_created ON activity_logs(workspace_id, created_at DESC);
