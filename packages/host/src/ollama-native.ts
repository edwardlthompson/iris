/**
 * Native Ollama `/api/chat` NDJSON streaming adapter & local model discovery (#161).
 * Honors dynamic `num_ctx`, `keep_alive`, `think`, `num_predict`, `presence_penalty`, `format`,
 * and strips Anthropic `cache_control` content blocks cleanly.
 */

import { isEmbeddingOnlyModelName, lmStudioBaseUrl, ollamaBaseUrl } from "./local-model-ref.js";
import type { DynamicLocalBudget } from "./local-hardware-budget.js";

export type OllamaNativeToolCall = {
  id: string;
  type?: "function";
  function: { name: string; arguments: string };
};

export type OllamaStepResult = {
  ok: boolean;
  status: number;
  errorText: string;
  model: string;
  content: string;
  toolCalls: OllamaNativeToolCall[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** Upstream `finish_reason` (e.g. stop, length); empty when the stream never reported one. */
  finishReason?: string | undefined;
  /** True when the stream ended without a usage report. */
  usageMissing?: boolean | undefined;
  /** Accumulated `reasoning_content` (thinking) from models when `content` may be empty. */
  reasoningContent?: string | undefined;
};

type OpenAIMsg = {
  role?: string;
  content?: unknown;
  tool_calls?: Array<{
    id?: string;
    function?: { name?: string; arguments?: string | Record<string, unknown> };
  }>;
  tool_name?: string;
};

function flattenContent(content: unknown): { text: string; images: string[] } {
  if (typeof content === "string") return { text: content, images: [] };
  if (!Array.isArray(content)) return { text: String(content ?? ""), images: [] };
  const texts: string[] = [];
  const images: string[] = [];
  for (const part of content) {
    if (!part || typeof part !== "object") continue;
    const p = part as { type?: string; text?: string; image_url?: { url?: string } };
    if (p.type === "text" && typeof p.text === "string") {
      texts.push(p.text);
    } else if (p.type === "image_url" && typeof p.image_url?.url === "string") {
      const url = p.image_url.url;
      const b64 = /^data:image\/[^;]+;base64,(.+)$/i.exec(url)?.[1];
      if (b64) images.push(b64);
    }
  }
  return { text: texts.join("\n"), images };
}

function safeParseArgsObj(
  raw: string | Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw)) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function toOllamaMessages(messages: readonly unknown[]): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const raw of messages) {
    const m = raw as OpenAIMsg;
    const role = m.role || "user";
    const { text, images } = flattenContent(m.content);
    const entry: Record<string, unknown> = { role, content: text };
    if (images.length > 0 && role === "user") entry.images = images;
    if (role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      entry.tool_calls = m.tool_calls.map((tc) => ({
        function: {
          name: tc.function?.name ?? "",
          arguments: safeParseArgsObj(tc.function?.arguments),
        },
      }));
    }
    if (role === "tool" && m.tool_name) entry.tool_name = m.tool_name;
    out.push(entry);
  }
  return out;
}

export async function postOllamaChatStream(opts: {
  base: string;
  model: string;
  messages: readonly unknown[];
  tools?: readonly unknown[] | undefined;
  budget: DynamicLocalBudget;
  think?: boolean | undefined;
  format?: "json" | Record<string, unknown> | undefined;
  temperature?: number | undefined;
  abortSignal?: AbortSignal | undefined;
  fetchImpl?: typeof fetch | undefined;
  makeTimeoutError?: (message: string, preToken: boolean) => Error;
  onDelta?: ((text: string, kind: "thought" | "text") => void) | undefined;
}): Promise<OllamaStepResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = opts.base.replace(/\/+$/, "");
  const effectiveThink = opts.budget.thinkSupported
    ? (opts.think ?? opts.budget.thinkForAct)
    : undefined;
  const temp =
    opts.temperature ?? (effectiveThink ? opts.budget.temperaturePlan : opts.budget.temperatureAct);
  const effectiveNumPredict = effectiveThink
    ? Math.max(opts.budget.numPredict, Math.min(3_072, Math.floor(opts.budget.numCtx * 0.45)))
    : opts.budget.numPredict;
  const options: Record<string, unknown> = {
    num_ctx: opts.budget.numCtx,
    num_predict: effectiveNumPredict,
    temperature: temp,
  };
  if (effectiveThink) {
    options.presence_penalty = opts.budget.presencePenalty;
  }
  const payload: Record<string, unknown> = {
    model: opts.model,
    messages: toOllamaMessages(opts.messages),
    stream: true,
    keep_alive: opts.budget.keepAlive,
    options,
  };
  if (opts.tools && opts.tools.length > 0) payload.tools = opts.tools;
  if (effectiveThink !== undefined) payload.think = effectiveThink;
  if (opts.format !== undefined) payload.format = opts.format;

  const idleCtrl = new AbortController();
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let sawChunk = false;
  let timedOutPreToken = false;
  const clearIdle = () => {
    if (idleTimer !== undefined) {
      clearTimeout(idleTimer);
      idleTimer = undefined;
    }
  };
  const armIdle = (ms: number, preToken: boolean) => {
    clearIdle();
    idleTimer = setTimeout(() => {
      timedOutPreToken = preToken;
      idleCtrl.abort(new Error(`timeout:${preToken ? "pre" : "mid"}`));
    }, ms);
  };
  const combined = opts.abortSignal
    ? AbortSignal.any([opts.abortSignal, idleCtrl.signal])
    : idleCtrl.signal;

  const makeErr = (msg: string, preToken: boolean) =>
    opts.makeTimeoutError ? opts.makeTimeoutError(msg, preToken) : new Error(msg);

  armIdle(opts.budget.preTokenTimeoutMs, true);
  let res: Response;
  try {
    res = await fetchImpl(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: combined,
    });
  } catch (err) {
    clearIdle();
    if (idleCtrl.signal.aborted) {
      throw makeErr(
        `Ollama ${opts.model} produced no response within ${Math.round(opts.budget.preTokenTimeoutMs / 1000)}s.`,
        true,
      );
    }
    throw err;
  }

  if (!res.ok) {
    clearIdle();
    const errorText = await res.text().catch(() => "");
    return {
      ok: false,
      status: res.status,
      errorText,
      model: opts.model,
      content: "",
      toolCalls: [],
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    };
  }

  const reader = res.body?.getReader();
  if (!reader) {
    clearIdle();
    const body = (await res.json().catch(() => ({}))) as {
      message?: {
        content?: string;
        thinking?: string;
        tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: unknown } }>;
      };
      prompt_eval_count?: number;
      eval_count?: number;
      done_reason?: string;
    };
    const tcs: OllamaNativeToolCall[] = (body.message?.tool_calls ?? []).map((tc, i) => ({
      id: tc.id || `ollama_tc_${i + 1}`,
      type: "function",
      function: {
        name: tc.function?.name ?? "",
        arguments:
          typeof tc.function?.arguments === "string"
            ? tc.function.arguments
            : JSON.stringify(tc.function?.arguments ?? {}),
      },
    }));
    return {
      ok: true,
      status: res.status,
      errorText: "",
      model: opts.model,
      content: body.message?.content ?? "",
      reasoningContent: body.message?.thinking || undefined,
      toolCalls: tcs,
      inputTokens: body.prompt_eval_count ?? 0,
      outputTokens: body.eval_count ?? 0,
      costUsd: 0,
      finishReason: body.done_reason,
      usageMissing: body.prompt_eval_count === undefined && body.eval_count === undefined,
    };
  }

  const decoder = new TextDecoder();
  let buf = "";
  let content = "";
  let reasoning = "";
  const toolCalls: OllamaNativeToolCall[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let finishReason = "";
  let sawUsage = false;

  const consumeLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let chunk: {
      error?: string;
      message?: {
        content?: string;
        thinking?: string;
        tool_calls?: Array<{
          id?: string;
          function?: { name?: string; arguments?: unknown };
        }>;
      };
      prompt_eval_count?: number;
      eval_count?: number;
      done_reason?: string;
      done?: boolean;
    };
    try {
      chunk = JSON.parse(trimmed) as typeof chunk;
    } catch {
      return;
    }
    if (chunk.error) throw new Error(chunk.error);
    if (chunk.message?.thinking) {
      reasoning += chunk.message.thinking;
      opts.onDelta?.(chunk.message.thinking, "thought");
    }
    if (chunk.message?.content) {
      content += chunk.message.content;
      opts.onDelta?.(chunk.message.content, "text");
    }
    if (Array.isArray(chunk.message?.tool_calls)) {
      for (const tc of chunk.message.tool_calls) {
        if (!tc.function?.name) continue;
        toolCalls.push({
          id: tc.id || `ollama_tc_${toolCalls.length + 1}`,
          type: "function",
          function: {
            name: tc.function.name,
            arguments:
              typeof tc.function.arguments === "string"
                ? tc.function.arguments
                : JSON.stringify(tc.function.arguments ?? {}),
          },
        });
      }
    }
    if (typeof chunk.prompt_eval_count === "number") {
      inputTokens = chunk.prompt_eval_count;
      sawUsage = true;
    }
    if (typeof chunk.eval_count === "number") {
      outputTokens = chunk.eval_count;
      sawUsage = true;
    }
    if (chunk.done_reason) finishReason = chunk.done_reason;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!sawChunk) {
        sawChunk = true;
      }
      armIdle(opts.budget.streamIdleMs, false);
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) consumeLine(line);
    }
    if (buf.trim()) consumeLine(buf);
  } catch (err) {
    if (idleCtrl.signal.aborted) {
      throw makeErr(
        timedOutPreToken
          ? `Ollama ${opts.model} stalled before first token.`
          : `Ollama ${opts.model} stalled mid-stream.`,
        timedOutPreToken,
      );
    }
    throw err;
  } finally {
    clearIdle();
    reader.releaseLock();
  }

  return {
    ok: true,
    status: res.status,
    errorText: "",
    model: opts.model,
    content,
    reasoningContent: reasoning || undefined,
    toolCalls,
    inputTokens,
    outputTokens,
    costUsd: 0,
    finishReason: finishReason || undefined,
    usageMissing: !sawUsage,
  };
}

/**
 * Discovers live local chat/coding models from both Ollama (`/api/tags`, skipping embedding-only
 * models) and LM Studio (`/v1/models`). Returns canonical IDs (`ollama:<tag>`, `lmstudio:<id>`).
 */
export async function discoverLocalModels(
  deps: {
    fetchImpl?: typeof fetch;
    ollamaUrl?: string;
    lmStudioUrl?: string;
    env?: NodeJS.ProcessEnv;
  } = {},
): Promise<string[]> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const oBase = (deps.ollamaUrl ?? ollamaBaseUrl(deps.env)).replace(/\/+$/, "");
  const lBase = (deps.lmStudioUrl ?? lmStudioBaseUrl(deps.env)).replace(/\/+$/, "");
  const out: string[] = [];

  const [oTags, lModels] = await Promise.all([
    fetchImpl(`${oBase}/api/tags`, { signal: AbortSignal.timeout(1_500) })
      .then(async (r) =>
        r.ok
          ? (((await r.json()) as { models?: Array<{ name?: string; model?: string }> }).models ??
            [])
          : [],
      )
      .catch(() => []),
    fetchImpl(`${lBase}/v1/models`, { signal: AbortSignal.timeout(1_500) })
      .then(async (r) =>
        r.ok ? (((await r.json()) as { data?: Array<{ id?: string }> }).data ?? []) : [],
      )
      .catch(() => []),
  ]);

  const checkOllama = oTags
    .map((m) => (m.name || m.model || "").trim())
    .filter((name) => Boolean(name) && !isEmbeddingOnlyModelName(name));

  // Verify via /api/show that candidates aren't embedding-only models with non-standard names.
  const checked = await Promise.all(
    checkOllama.slice(0, 12).map(async (name) => {
      try {
        const res = await fetchImpl(`${oBase}/api/show`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: name }),
          signal: AbortSignal.timeout(1_500),
        });
        if (!res.ok) return name;
        const body = (await res.json()) as { capabilities?: string[] };
        if (
          Array.isArray(body.capabilities) &&
          body.capabilities.length > 0 &&
          body.capabilities.every((c) => c.toLowerCase() === "embedding")
        ) {
          return null;
        }
      } catch {
        /* keep name when /api/show is unavailable */
      }
      return name;
    }),
  );
  for (const name of checked) {
    if (name) out.push(`ollama:${name}`);
  }
  for (const m of lModels) {
    const id = (m.id || "").trim();
    if (id && !isEmbeddingOnlyModelName(id)) out.push(`lmstudio:${id}`);
  }
  return [...new Set(out)];
}
