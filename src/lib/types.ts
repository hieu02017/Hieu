export interface WorkspaceDTO {
  id: string;
  name: string;
  niche: string;
  targetAudience: string;
  contentGoals: string;
  defaultLanguage: string;
  timezone: string;
  autoPublishEnabled: boolean;
  autoPublishDailyLimit: number;
  autoPublishWindowStart: string;
  autoPublishWindowEnd: string;
  requireApprovalForAi: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogDTO {
  id: string;
  workspaceId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface OverviewResponse {
  workspace: WorkspaceDTO;
  metrics: {
    totalIdeas: number;
    totalPosts: number;
    totalBrandVoices: number;
    totalPillars: number;
    postCounts: {
      draft: number;
      pending_approval: number;
      approved: number;
      rejected: number;
      scheduled: number;
      publishing: number;
      published: number;
      failed: number;
    };
  };
  readiness: {
    workspaceProfileCompleted: boolean;
    aiProviderConfigured: boolean;
    aiProviderVerified: boolean;
    activeAiProvider: {
      provider: string;
      model: string | null;
      status: string;
      keyHint: string;
    } | null;
    metaAppConfigured: boolean;
    connectedThreadsAccounts: Array<{
      id: string;
      username: string;
      displayName: string | null;
      status: string;
      tokenExpiresAt: string | null;
    }>;
  };
  recentActivity: ActivityLogDTO[];
}

export interface HealthResponse {
  status: "healthy" | "degraded";
  checkedAt: string;
  totalLatencyMs: number;
  services: {
    database: {
      connected: boolean;
      latencyMs: number;
      tablesReady: number;
      tablesExpected: number;
      missingTables: string[];
      error: string | null;
    };
    encryption: {
      configured: boolean;
      algorithm: string;
    };
    aiProvider: {
      configured: boolean;
      verified: boolean;
    };
    metaThreads: {
      appConfigured: boolean;
      connectedAccounts: number;
    };
  };
}

export interface IntegrationDTO {
  id: string;
  provider: "openai" | "anthropic" | "gemini" | "custom_openai" | "meta_threads";
  label: string;
  keyHint: string;
  defaultModel: string | null;
  baseUrl: string | null;
  isActive: boolean;
  status: "configured" | "verified" | "error" | "disconnected";
  lastError: string | null;
  lastVerifiedAt: string | null;
  updatedAt: string;
}
