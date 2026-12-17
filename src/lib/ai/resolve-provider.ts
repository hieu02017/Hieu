import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationCredentials } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import {
  AI_PROVIDER_CATALOG,
  createAIProvider,
  type AIProviderAdapter,
  type AIProviderId,
} from "./provider";

export interface ResolvedAIProvider {
  adapter: AIProviderAdapter;
  provider: AIProviderId;
  model: string;
  source: "database" | "environment";
}

export class AINotConfiguredError extends Error {
  readonly code = "AI_NOT_CONFIGURED";
  constructor() {
    super(
      "Chưa cấu hình AI Provider API Key. Vui lòng vào Settings → AI Provider Vault để thêm khóa OpenAI, Anthropic, Gemini hoặc endpoint tương thích."
    );
    this.name = "AINotConfiguredError";
  }
}

export async function resolveActiveAIProvider(
  workspaceId: string
): Promise<ResolvedAIProvider> {
  const rows = await db
    .select()
    .from(integrationCredentials)
    .where(
      and(
        eq(integrationCredentials.workspaceId, workspaceId),
        eq(integrationCredentials.isActive, true)
      )
    );

  let aiRow = rows.find((r) => r.provider !== "meta_threads");

  // Multi-workspace convenience: fall back to Admin's shared active AI key from any workspace
  if (!aiRow) {
    const globalRows = await db
      .select()
      .from(integrationCredentials)
      .where(eq(integrationCredentials.isActive, true));
    aiRow = globalRows.find((r) => r.provider !== "meta_threads");
  }

  if (aiRow) {
    const decrypted = JSON.parse(decryptSecret(aiRow.encryptedPayload)) as {
      apiKey?: string;
    };
    if (decrypted.apiKey?.trim()) {
      const providerId = aiRow.provider as AIProviderId;
      const model =
        aiRow.defaultModel?.trim() || AI_PROVIDER_CATALOG[providerId].defaultModel;
      return {
        adapter: createAIProvider({
          provider: providerId,
          apiKey: decrypted.apiKey.trim(),
          defaultModel: model,
          baseUrl: aiRow.baseUrl,
        }),
        provider: providerId,
        model,
        source: "database",
      };
    }
  }

  // Fallback to server-side environment variables if set
  if (process.env.OPENAI_API_KEY?.trim()) {
    const model = AI_PROVIDER_CATALOG.openai.defaultModel;
    return {
      adapter: createAIProvider({
        provider: "openai",
        apiKey: process.env.OPENAI_API_KEY.trim(),
        defaultModel: model,
      }),
      provider: "openai",
      model,
      source: "environment",
    };
  }

  if (process.env.ANTHROPIC_API_KEY?.trim()) {
    const model = AI_PROVIDER_CATALOG.anthropic.defaultModel;
    return {
      adapter: createAIProvider({
        provider: "anthropic",
        apiKey: process.env.ANTHROPIC_API_KEY.trim(),
        defaultModel: model,
      }),
      provider: "anthropic",
      model,
      source: "environment",
    };
  }

  if (process.env.GEMINI_API_KEY?.trim()) {
    const model = AI_PROVIDER_CATALOG.gemini.defaultModel;
    return {
      adapter: createAIProvider({
        provider: "gemini",
        apiKey: process.env.GEMINI_API_KEY.trim(),
        defaultModel: model,
      }),
      provider: "gemini",
      model,
      source: "environment",
    };
  }

  throw new AINotConfiguredError();
}

export function extractJsonObject<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  const slice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;
  return JSON.parse(slice) as T;
}
