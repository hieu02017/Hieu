export type AIProviderId = "openai" | "anthropic" | "gemini" | "custom_openai";

export interface AIGenerateRequest {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface AIGenerateResponse {
  content: string;
  model: string;
  provider: AIProviderId;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface AIProviderConfig {
  provider: AIProviderId;
  apiKey: string;
  defaultModel: string;
  baseUrl?: string | null;
}

export interface AIConnectionTestResult {
  ok: boolean;
  provider: AIProviderId;
  model: string;
  latencyMs: number;
  message: string;
  statusCode?: number;
}

export interface AIProviderAdapter {
  readonly id: AIProviderId;
  generate(req: AIGenerateRequest): Promise<AIGenerateResponse>;
  testConnection(): Promise<AIConnectionTestResult>;
}

export const AI_PROVIDER_CATALOG: Record<
  AIProviderId,
  {
    name: string;
    description: string;
    defaultModel: string;
    models: string[];
    defaultBaseUrl: string;
    keyPlaceholder: string;
  }
> = {
  openai: {
    name: "OpenAI",
    description: "GPT-4.1 / GPT-4o cho sáng tạo nội dung & structured JSON.",
    defaultModel: "gpt-4.1-mini",
    models: ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-4o-mini"],
    defaultBaseUrl: "https://api.openai.com/v1",
    keyPlaceholder: "sk-proj-...",
  },
  anthropic: {
    name: "Anthropic Claude",
    description: "Claude Sonnet / Haiku với văn phong tự nhiên, giàu sắc thái.",
    defaultModel: "claude-sonnet-4-20250514",
    models: ["claude-sonnet-4-20250514", "claude-3-5-haiku-20241022"],
    defaultBaseUrl: "https://api.anthropic.com/v1",
    keyPlaceholder: "sk-ant-...",
  },
  gemini: {
    name: "Google Gemini",
    description: "Gemini 3.5 Flash-Lite / Pro tối ưu chi phí và tốc độ xử lý tiếng Việt.",
    defaultModel: "gemini-3.5-flash-lite",
    models: ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.5-pro"],
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keyPlaceholder: "AIza...",
  },
  custom_openai: {
    name: "OpenAI-Compatible Endpoint",
    description: "Kết nối Groq (api.groq.com/openai/v1), OpenRouter hoặc model self-hosted.",
    defaultModel: "openai/gpt-oss-120b",
    models: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    keyPlaceholder: "gsk_... hoặc sk-or-...",
  },
};

class OpenAICompatibleAdapter implements AIProviderAdapter {
  readonly id: AIProviderId;
  private config: AIProviderConfig;

  constructor(config: AIProviderConfig) {
    this.id = config.provider;
    this.config = config;
  }

  private getBaseUrl(): string {
    return (
      this.config.baseUrl?.replace(/\/+$/, "") ||
      AI_PROVIDER_CATALOG[this.id].defaultBaseUrl
    );
  }

  async generate(req: AIGenerateRequest): Promise<AIGenerateResponse> {
    const model = req.model || this.config.defaultModel;
    const response = await fetch(`${this.getBaseUrl()}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: req.temperature ?? 0.7,
        max_tokens: req.maxTokens ?? 1800,
        ...(req.jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: req.systemPrompt },
          { role: "user", content: req.userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(
        `AI provider (${this.id}) returned HTTP ${response.status}: ${errText.slice(0, 300)}`
      );
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content ?? "";
    return {
      content,
      model: data?.model ?? model,
      provider: this.id,
      usage: data?.usage
        ? {
            promptTokens: data.usage.prompt_tokens,
            completionTokens: data.usage.completion_tokens,
            totalTokens: data.usage.total_tokens,
          }
        : undefined,
    };
  }

  async testConnection(): Promise<AIConnectionTestResult> {
    const start = Date.now();
    try {
      const response = await fetch(`${this.getBaseUrl()}/models`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        signal: AbortSignal.timeout(8000),
      });
      const latencyMs = Date.now() - start;
      if (!response.ok) {
        const errBody = await response.text();
        return {
          ok: false,
          provider: this.id,
          model: this.config.defaultModel,
          latencyMs,
          statusCode: response.status,
          message: `Xác thực thất bại (HTTP ${response.status}): ${errBody.slice(0, 180)}`,
        };
      }
      return {
        ok: true,
        provider: this.id,
        model: this.config.defaultModel,
        latencyMs,
        statusCode: response.status,
        message: `Kết nối thành công tới ${AI_PROVIDER_CATALOG[this.id].name} (${latencyMs}ms).`,
      };
    } catch (error) {
      return {
        ok: false,
        provider: this.id,
        model: this.config.defaultModel,
        latencyMs: Date.now() - start,
        message:
          error instanceof Error
            ? `Không thể kết nối tới endpoint: ${error.message}`
            : "Lỗi kết nối không xác định.",
      };
    }
  }
}

class AnthropicAdapter implements AIProviderAdapter {
  readonly id: AIProviderId = "anthropic";
  private config: AIProviderConfig;

  constructor(config: AIProviderConfig) {
    this.config = config;
  }

  private getBaseUrl(): string {
    return (
      this.config.baseUrl?.replace(/\/+$/, "") ||
      AI_PROVIDER_CATALOG.anthropic.defaultBaseUrl
    );
  }

  async generate(req: AIGenerateRequest): Promise<AIGenerateResponse> {
    const model = req.model || this.config.defaultModel;
    const response = await fetch(`${this.getBaseUrl()}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.config.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: req.maxTokens ?? 1800,
        temperature: req.temperature ?? 0.7,
        system: req.systemPrompt,
        messages: [{ role: "user", content: req.userPrompt }],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(
        `Anthropic API returned HTTP ${response.status}: ${errText.slice(0, 300)}`
      );
    }

    const data = await response.json();
    const content = data?.content?.[0]?.text ?? "";
    return {
      content,
      model: data?.model ?? model,
      provider: "anthropic",
      usage: data?.usage
        ? {
            promptTokens: data.usage.input_tokens,
            completionTokens: data.usage.output_tokens,
            totalTokens:
              (data.usage.input_tokens ?? 0) + (data.usage.output_tokens ?? 0),
          }
        : undefined,
    };
  }

  async testConnection(): Promise<AIConnectionTestResult> {
    const start = Date.now();
    try {
      const response = await fetch(`${this.getBaseUrl()}/models`, {
        method: "GET",
        headers: {
          "x-api-key": this.config.apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: AbortSignal.timeout(8000),
      });
      const latencyMs = Date.now() - start;
      if (!response.ok) {
        const errBody = await response.text();
        return {
          ok: false,
          provider: "anthropic",
          model: this.config.defaultModel,
          latencyMs,
          statusCode: response.status,
          message: `Xác thực Anthropic thất bại (HTTP ${response.status}): ${errBody.slice(0, 180)}`,
        };
      }
      return {
        ok: true,
        provider: "anthropic",
        model: this.config.defaultModel,
        latencyMs,
        statusCode: response.status,
        message: `Kết nối Anthropic Claude thành công (${latencyMs}ms).`,
      };
    } catch (error) {
      return {
        ok: false,
        provider: "anthropic",
        model: this.config.defaultModel,
        latencyMs: Date.now() - start,
        message:
          error instanceof Error
            ? `Không thể kết nối Anthropic: ${error.message}`
            : "Lỗi kết nối không xác định.",
      };
    }
  }
}

class GeminiAdapter implements AIProviderAdapter {
  readonly id: AIProviderId = "gemini";
  private config: AIProviderConfig;

  constructor(config: AIProviderConfig) {
    this.config = config;
  }

  private getBaseUrl(): string {
    return (
      this.config.baseUrl?.replace(/\/+$/, "") ||
      AI_PROVIDER_CATALOG.gemini.defaultBaseUrl
    );
  }

  async generate(req: AIGenerateRequest): Promise<AIGenerateResponse> {
    const model = req.model || this.config.defaultModel;
    const response = await fetch(
      `${this.getBaseUrl()}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.config.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: req.userPrompt }] }],
          generationConfig: {
            temperature: req.temperature ?? 0.7,
            maxOutputTokens: req.maxTokens ?? 1800,
            ...(req.jsonMode
              ? { responseMimeType: "application/json" }
              : {}),
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(
        `Gemini API returned HTTP ${response.status}: ${errText.slice(0, 300)}`
      );
    }

    const data = await response.json();
    const content =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? "")
        .join("") ?? "";
    return {
      content,
      model,
      provider: "gemini",
      usage: data?.usageMetadata
        ? {
            promptTokens: data.usageMetadata.promptTokenCount,
            completionTokens: data.usageMetadata.candidatesTokenCount,
            totalTokens: data.usageMetadata.totalTokenCount,
          }
        : undefined,
    };
  }

  async testConnection(): Promise<AIConnectionTestResult> {
    const start = Date.now();
    try {
      const response = await fetch(
        `${this.getBaseUrl()}/models?key=${encodeURIComponent(this.config.apiKey)}`,
        {
          method: "GET",
          signal: AbortSignal.timeout(8000),
        }
      );
      const latencyMs = Date.now() - start;
      if (!response.ok) {
        const errBody = await response.text();
        return {
          ok: false,
          provider: "gemini",
          model: this.config.defaultModel,
          latencyMs,
          statusCode: response.status,
          message: `Xác thực Gemini thất bại (HTTP ${response.status}): ${errBody.slice(0, 180)}`,
        };
      }
      return {
        ok: true,
        provider: "gemini",
        model: this.config.defaultModel,
        latencyMs,
        statusCode: response.status,
        message: `Kết nối Google Gemini thành công (${latencyMs}ms).`,
      };
    } catch (error) {
      return {
        ok: false,
        provider: "gemini",
        model: this.config.defaultModel,
        latencyMs: Date.now() - start,
        message:
          error instanceof Error
            ? `Không thể kết nối Gemini: ${error.message}`
            : "Lỗi kết nối không xác định.",
      };
    }
  }
}

export function createAIProvider(config: AIProviderConfig): AIProviderAdapter {
  switch (config.provider) {
    case "openai":
    case "custom_openai":
      return new OpenAICompatibleAdapter(config);
    case "anthropic":
      return new AnthropicAdapter(config);
    case "gemini":
      return new GeminiAdapter(config);
  }
}
