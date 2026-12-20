import { CloudApiError, CloudValidationError, type CloudFetch } from "./types.js";

export type DirectChatProvider = "venice" | "openai" | "deepseek" | "anthropic" | "gemini";

export interface DirectChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface DirectChatRequest {
  provider: DirectChatProvider;
  apiKey: string;
  model?: string;
  messages: DirectChatMessage[];
  maxTokens?: number;
  fetch?: CloudFetch;
}

export interface DirectChatResponse {
  provider: DirectChatProvider;
  model: string;
  text: string;
  promptTokens?: number | undefined;
  completionTokens?: number | undefined;
}

const DEFAULT_MODELS: Record<DirectChatProvider, string> = {
  venice: "llama-3.3-70b",
  openai: "gpt-4o-mini",
  deepseek: "deepseek-chat",
  anthropic: "claude-sonnet-4-20250514",
  gemini: "gemini-2.5-flash",
};

const OPENAI_ENDPOINTS: Record<"venice" | "openai" | "deepseek", string> = {
  venice: "https://api.venice.ai/api/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  deepseek: "https://api.deepseek.com/chat/completions",
};

export function defaultDirectModel(provider: DirectChatProvider): string {
  return DEFAULT_MODELS[provider];
}

export async function sendDirectCloudChat(req: DirectChatRequest): Promise<DirectChatResponse> {
  const apiKey = req.apiKey.trim();
  if (!apiKey) {
    throw new CloudValidationError(`${req.provider} API key is empty`);
  }
  const nonEmpty = req.messages.filter((m) => m.content.trim().length > 0);
  if (nonEmpty.length === 0) {
    throw new CloudValidationError("messages are empty");
  }
  const model = req.model?.trim() || DEFAULT_MODELS[req.provider];
  const doFetch = req.fetch ?? globalThis.fetch;
  if (typeof doFetch !== "function") {
    throw new CloudValidationError("fetch is unavailable");
  }
  const maxTokens = req.maxTokens ?? 2048;

  if (req.provider === "anthropic") {
    const systemText = nonEmpty
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const chatMsgs = nonEmpty
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content }));
    const res = await doFetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        ...(systemText ? { system: systemText } : {}),
        messages: chatMsgs,
      }),
    });
    if (!res.ok) throw new CloudApiError("claude", res.status);
    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = (data.content || [])
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text)
      .join("");
    return {
      provider: "anthropic",
      model,
      text,
      promptTokens: data.usage?.input_tokens,
      completionTokens: data.usage?.output_tokens,
    };
  }

  if (req.provider === "gemini") {
    const systemText = nonEmpty
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const contents = nonEmpty
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await doFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
        contents,
        generationConfig: { maxOutputTokens: maxTokens },
      }),
    });
    if (!res.ok) throw new CloudApiError("antigravity", res.status);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = (data.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || "")
      .join("");
    return {
      provider: "gemini",
      model,
      text,
      promptTokens: data.usageMetadata?.promptTokenCount,
      completionTokens: data.usageMetadata?.candidatesTokenCount,
    };
  }

  const endpoint = OPENAI_ENDPOINTS[req.provider];
  const res = await doFetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: nonEmpty,
      max_tokens: maxTokens,
    }),
  });
  if (!res.ok) throw new CloudApiError("cursor", res.status);
  const data = (await res.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  return {
    provider: req.provider,
    model: data.model || model,
    text: data.choices?.[0]?.message?.content || "",
    promptTokens: data.usage?.prompt_tokens,
    completionTokens: data.usage?.completion_tokens,
  };
}
