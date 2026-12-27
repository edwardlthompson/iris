import { CHAT_ONLY_TOOLS, POOL_TOOLS, selectLocalTools, selectScopedTools } from "./pool-tools.js";
import { computeDynamicLocalBudget, type DynamicLocalBudget } from "./local-hardware-budget.js";
import { lmStudioBaseUrl, ollamaBaseUrl, parseModelRef } from "./local-model-ref.js";
import { postOllamaChatStream } from "./ollama-native.js";
import { estimateTurnCostUsd, estimateUnreportedCostUsd } from "./cost-estimate.js";
import {
  buildOllamaStrictTools,
  clampLocalTemperature,
  isSmallOrLocalModel,
} from "./supervisor/local-profile.js";

export type StreamToolCall = {
  id: string;
  type?: "function";
  function: { name: string; arguments: string };
};

export type PoolStepResult = {
  ok: boolean;
  status: number;
  errorText: string;
  model: string;
  content: string;
  toolCalls: StreamToolCall[];
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  costUsd: number;
  /** Upstream `finish_reason` (e.g. stop, length); empty when the stream never reported one. */
  finishReason?: string | undefined;
  /** True when the stream ended without a usage report. */
  usageMissing?: boolean | undefined;
  /** Accumulated `reasoning_content` (thinking) from models like DeepSeek when `content` may be empty. */
  reasoningContent?: string | undefined;
};

// 500 is retried too: LiteLLM returns it when Venice fails, and Venice often answers the next request.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function toolName(tool: unknown): string {
  return (tool as { function?: { name?: string } }).function?.name ?? "";
}

function withPrefixCache(
  messages: unknown[],
  tools: unknown[],
): { messages: unknown[]; tools: unknown[] } {
  const cachedMessages = messages.map((m, idx) => {
    const msg = m as { role?: string; content?: unknown };
    if (idx === 0 && msg.role === "system" && typeof msg.content === "string") {
      return {
        ...msg,
        content: [{ type: "text", text: msg.content, cache_control: { type: "ephemeral" } }],
      };
    }
    return m;
  });
  const cachedTools = tools.map((t, idx) =>
    idx === tools.length - 1
      ? { ...(t as Record<string, unknown>), cache_control: { type: "ephemeral" } }
      : t,
  );
  return { messages: cachedMessages, tools: cachedTools };
}
const RETRY_DELAYS_MS = [1500, 4000];

/**
 * Socket errors that mean the connection dropped or never opened. The request got no answer, so sending it again is safe.
 * ECONNREFUSED is left out on purpose: nothing is listening, and a few seconds will not change that.
 */
const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
]);

/** True for a "fetch failed" whose socket cause is in TRANSIENT_NETWORK_CODES. */
function isDroppedConnection(err: unknown): boolean {
  if (!(err instanceof TypeError) || !/fetch failed/i.test(err.message)) return false;
  const code = (err as { cause?: { code?: unknown } }).cause?.code;
  return typeof code === "string" && TRANSIENT_NETWORK_CODES.has(code);
}

async function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new Error("aborted");
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new Error("aborted"));
      },
      { once: true },
    );
  });
}

/** Raised when a pool stream stalls before the first chunk or between chunks. */
export class PoolStreamTimeoutError extends Error {
  readonly preToken: boolean;
  constructor(message: string, preToken: boolean) {
    super(message);
    this.name = "PoolStreamTimeoutError";
    this.preToken = preToken;
  }
}

/**
 * Calls LiteLLM `/v1/chat/completions` with `stream: true` and streams text/reasoning deltas live.
 * Automatically retries transient 429/500/502/503/504 responses and handles non-SSE JSON responses.
 */
export async function postPoolStream(opts: {
  base: string;
  key: string;
  model: string;
  messages: unknown[];
  tools: boolean;
  chatOnly?: boolean | undefined;
  /** Scoped tool budget on chatOnly turns: `readonly` keeps read/web tools only, `auto` detects edit intent. */
  chatToolBudget?: "auto" | "readonly" | "full" | undefined;
  /** Original user prompt for task-scoped tool selection (#58). */
  scopedPrompt?: string | undefined;
  /** Tools added for this call only, such as the bot tools for a bot turn. */
  extraTools?: readonly unknown[] | undefined;
  /** Tool names left out of this call, such as the web tools when a bot's web search is off. */
  omitTools?: readonly string[] | undefined;
  reasoningEffort?: "low" | "medium" | "high" | undefined;
  temperature?: number | undefined;
  /** Dynamic hardware/model budget computed for local inference (#160). */
  localBudget?: DynamicLocalBudget | undefined;
  /** Override thinking toggle on thinking-capable Ollama models. */
  think?: boolean | undefined;
  /** Optional structured JSON schema format for native Ollama `/api/chat`. */
  format?: "json" | Record<string, unknown> | undefined;
  /** Disable schema tightening on graduated HTTP 400 fallback while keeping tools active. */
  disableStrictTools?: boolean | undefined;
  abortSignal?: AbortSignal | undefined;
  /** Override pre-first-chunk stall timeout (defaults to 90_000 ms). */
  preTokenTimeoutMs?: number | undefined;
  /** Override per-chunk idle timeout once streaming starts (defaults to 300_000 ms). */
  streamIdleMs?: number | undefined;
  onDelta?: ((text: string, kind: "thought" | "text") => void) | undefined;
}): Promise<PoolStepResult> {
  const ref = parseModelRef(opts.model);
  const isLocalProfile = ref.isLocal || isSmallOrLocalModel(opts.model);
  const omit = new Set(opts.omitTools ?? []);
  const fullBase = opts.chatOnly
    ? selectScopedTools(CHAT_ONLY_TOOLS, {
        prompt: opts.scopedPrompt,
        chatOnly: true,
        chatToolBudget: opts.chatToolBudget,
      })
    : opts.scopedPrompt
      ? selectScopedTools(POOL_TOOLS, { prompt: opts.scopedPrompt })
      : POOL_TOOLS;
  const scopedBase = isLocalProfile
    ? selectScopedTools(
        selectLocalTools(opts.chatOnly ? CHAT_ONLY_TOOLS : POOL_TOOLS, {
          prompt: opts.scopedPrompt,
          chatOnly: opts.chatOnly,
        }),
        {
          prompt: opts.scopedPrompt,
          chatOnly: opts.chatOnly,
          chatToolBudget: opts.chatToolBudget,
        },
      )
    : fullBase;
  const activeTools = [...scopedBase, ...(opts.extraTools ?? [])].filter(
    (tool) => !omit.has(toolName(tool)),
  );
  const preparedTools =
    isLocalProfile && !opts.disableStrictTools ? buildOllamaStrictTools(activeTools) : activeTools;
  const effectiveTemp = isLocalProfile ? clampLocalTemperature(opts.temperature) : opts.temperature;

  // Route Ollama models through native `/api/chat` so `num_ctx`, `keep_alive`, `think`, and
  // `num_predict` actually take effect and Anthropic `cache_control` is never sent (#161).
  if (ref.provider === "ollama") {
    const budget =
      opts.localBudget ??
      computeDynamicLocalBudget(
        {
          gpu: null,
          ramMb: null,
          cpuCores: null,
          arch: null,
          unifiedMemory: false,
          freeDiskMb: null,
          probedAt: Date.now(),
        },
        16_384,
        {
          model: ref.rawModel,
          sizeBytes: null,
          loadedSizeBytes: null,
          loadedVramBytes: null,
          loadedContextLength: null,
          nativeContextLength: null,
          parameterBillions: null,
          capabilities: [],
          supportsThinking: false,
          supportsTools: true,
          supportsVision: false,
          defaultTemperature: null,
          defaultPresencePenalty: null,
          defaultTopK: null,
          defaultTopP: null,
        },
      );
    const nativeBase = (opts.base || ollamaBaseUrl()).replace(/\/+$/, "");
    const result = await postOllamaChatStream({
      base: nativeBase,
      model: ref.rawModel,
      messages: opts.messages,
      tools: opts.tools ? preparedTools : undefined,
      budget: {
        ...budget,
        preTokenTimeoutMs: opts.preTokenTimeoutMs ?? budget.preTokenTimeoutMs,
        streamIdleMs: opts.streamIdleMs ?? budget.streamIdleMs,
      },
      think: opts.think,
      format: opts.format,
      temperature: opts.temperature,
      abortSignal: opts.abortSignal,
      makeTimeoutError: (msg, pre) => new PoolStreamTimeoutError(msg, pre),
      onDelta: opts.onDelta,
    });
    return { ...result, model: ref.canonical };
  }

  const targetBase = ref.provider === "lmstudio" ? lmStudioBaseUrl() : opts.base;
  const targetModel = ref.provider === "lmstudio" ? ref.rawModel : opts.model;
  let res!: Response;
  let useReasoning = Boolean(opts.reasoningEffort) && !isLocalProfile;
  let useCacheControl = ref.supportsCacheControl && !isLocalProfile;
  const PRE_TOKEN_IDLE_MS =
    opts.preTokenTimeoutMs ??
    (isLocalProfile ? (opts.localBudget?.preTokenTimeoutMs ?? 90_000) : 90_000);
  const STREAM_IDLE_MS =
    opts.streamIdleMs ?? (isLocalProfile ? (opts.localBudget?.streamIdleMs ?? 180_000) : 300_000);
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let idleCtrl = new AbortController();
  let sawChunk = false;
  const clearIdle = () => {
    if (idleTimer !== undefined) {
      clearTimeout(idleTimer);
      idleTimer = undefined;
    }
  };
  const resetIdle = (ms: number, preToken: boolean) => {
    clearIdle();
    idleTimer = setTimeout(
      () =>
        idleCtrl.abort(
          new PoolStreamTimeoutError(
            preToken
              ? `Pool stream timed out after ${Math.round(ms / 1000)}s waiting for first token`
              : `Pool stream timed out after ${Math.round(ms / 1000)}s of inactivity`,
            preToken,
          ),
        ),
      ms,
    );
  };
  try {
    // The request's size in characters: what a reply with no usage report is priced from (#161).
    let requestChars = 0;
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
      idleCtrl = new AbortController();
      sawChunk = false;
      resetIdle(PRE_TOKEN_IDLE_MS, true);
      const signal = opts.abortSignal
        ? AbortSignal.any([opts.abortSignal, idleCtrl.signal])
        : idleCtrl.signal;
      const payload = useCacheControl
        ? withPrefixCache(opts.messages, preparedTools)
        : { messages: opts.messages, tools: preparedTools };
      requestChars = JSON.stringify(payload).length;
      try {
        res = await fetch(`${targetBase}/v1/chat/completions`, {
          method: "POST",
          signal,
          headers: {
            "content-type": "application/json",
            ...(opts.key ? { authorization: `Bearer ${opts.key}` } : {}),
          },
          body: JSON.stringify({
            model: targetModel,
            messages: payload.messages,
            stream: true,
            ...(ref.provider === "litellm" ? { stream_options: { include_usage: true } } : {}),
            ...(effectiveTemp !== undefined ? { temperature: effectiveTemp } : {}),
            ...(useReasoning && opts.reasoningEffort
              ? { reasoning_effort: opts.reasoningEffort }
              : {}),
            ...(opts.tools ? { tools: payload.tools } : {}),
          }),
        });
      } catch (err) {
        // The connection dropped before any reply. Send the same request again after the 5xx back-off.
        if (!isDroppedConnection(err) || attempt === RETRY_DELAYS_MS.length) throw err;
        clearIdle();
        await sleepAbortable(RETRY_DELAYS_MS[attempt]!, opts.abortSignal);
        continue;
      }
      if (res.status === 400 && useCacheControl) {
        clearIdle();
        useCacheControl = false;
        continue;
      }
      if (res.status === 400 && useReasoning) {
        clearIdle();
        useReasoning = false;
        continue;
      }
      if (!RETRYABLE_STATUS.has(res.status) || attempt === RETRY_DELAYS_MS.length) break;
      clearIdle();
      await sleepAbortable(RETRY_DELAYS_MS[attempt]!, opts.abortSignal);
    }
    const costHdr = Number(
      res.headers.get("x-litellm-response-cost") || res.headers.get("x-response-cost") || "0",
    );
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        errorText: await res.text().catch(() => ""),
        model: opts.model,
        content: "",
        toolCalls: [],
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
      };
    }
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!ctype.includes("text/event-stream") || !res.body) {
      const json = (await res.json()) as {
        model?: string;
        choices?: Array<{
          message?: {
            content?: string;
            reasoning_content?: string;
            tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }>;
          };
          finish_reason?: string | null;
        }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          cost?: number;
          cache_read_input_tokens?: number;
          cache_creation_input_tokens?: number;
          prompt_tokens_details?: { cached_tokens?: number };
          completion_tokens_details?: { reasoning_tokens?: number };
        };
      };
      const msg = json.choices?.[0]?.message;
      const exactCost =
        typeof json.usage?.cost === "number" && Number.isFinite(json.usage.cost)
          ? json.usage.cost
          : costHdr;
      const cacheReadTokens =
        json.usage?.cache_read_input_tokens ??
        json.usage?.prompt_tokens_details?.cached_tokens ??
        0;
      const cacheWriteTokens = json.usage?.cache_creation_input_tokens ?? 0;
      const reasoningTokens = json.usage?.completion_tokens_details?.reasoning_tokens ?? 0;
      const inTok = json.usage?.prompt_tokens ?? 0;
      const outTok = json.usage?.completion_tokens ?? 0;
      const replyChars =
        (msg?.content ?? "").length +
        (msg?.reasoning_content ?? "").length +
        (msg?.tool_calls ?? []).reduce((n, c) => n + (c.function?.arguments ?? "").length, 0);
      const finalCost =
        exactCost > 0
          ? exactCost
          : json.usage
            ? estimateTurnCostUsd({
                model: json.model || opts.model,
                inputTokens: inTok,
                outputTokens: outTok,
                cacheReadTokens,
                cacheWriteTokens,
              })
            : estimateUnreportedCostUsd(json.model || opts.model, requestChars, replyChars);
      return {
        ok: true,
        status: res.status,
        errorText: "",
        model: json.model || opts.model,
        content: typeof msg?.content === "string" ? msg.content : "",
        reasoningContent: typeof msg?.reasoning_content === "string" ? msg.reasoning_content : "",
        toolCalls: (msg?.tool_calls || []).map((c, idx) => ({
          id: c.id || `call_${idx}`,
          type: "function",
          function: { name: c.function?.name || "", arguments: c.function?.arguments || "" },
        })),
        inputTokens: inTok,
        outputTokens: outTok,
        ...(cacheReadTokens > 0 ? { cacheReadTokens } : {}),
        ...(cacheWriteTokens > 0 ? { cacheWriteTokens } : {}),
        ...(reasoningTokens > 0 ? { reasoningTokens } : {}),
        costUsd: finalCost,
        finishReason: json.choices?.[0]?.finish_reason || "",
        usageMissing: !json.usage,
      };
    }

    let resolvedModel = opts.model;
    let content = "";
    let reasoningContent = "";
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let reasoningTokens = 0;
    let streamCost = costHdr;
    let finishReason = "";
    let sawUsage = false;
    const callMap = new Map<number, StreamToolCall>();
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let pendingText = "";
    let pendingKind: "thought" | "text" = "text";
    let lastEmit = 0;

    const flushDelta = (force = false) => {
      if (!pendingText || !opts.onDelta) return;
      const now = Date.now();
      if (!force && now - lastEmit < 180 && pendingText.length < 160) return;
      opts.onDelta(pendingText, pendingKind);
      pendingText = "";
      lastEmit = now;
    };

    const processLine = (line: string): PoolStepResult | null => {
      if (!line.startsWith("data:")) return null;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") return null;
      let chunk: {
        model?: string;
        error?: { message?: string; code?: number; type?: string };
        usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
        choices?: Array<{
          finish_reason?: string | null;
          delta?: {
            content?: string;
            reasoning_content?: string;
            tool_calls?: Array<{
              index?: number;
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
      };
      try {
        chunk = JSON.parse(payload);
      } catch {
        return null;
      }
      if (chunk.error) {
        const status = typeof chunk.error.code === "number" ? chunk.error.code : 502;
        return {
          ok: false,
          status,
          errorText: chunk.error.message || JSON.stringify(chunk.error),
          model: resolvedModel,
          content,
          toolCalls: [],
          inputTokens,
          outputTokens,
          costUsd: streamCost,
          finishReason: finishReason || "error",
          usageMissing: !sawUsage,
        };
      }
      if (chunk.model) resolvedModel = chunk.model;
      if (chunk.usage) {
        sawUsage = true;
        inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
        outputTokens = chunk.usage.completion_tokens ?? outputTokens;
        const rawU = chunk.usage as {
          cache_read_input_tokens?: number;
          cache_creation_input_tokens?: number;
          prompt_tokens_details?: { cached_tokens?: number };
          completion_tokens_details?: { reasoning_tokens?: number };
        };
        const cr = rawU.cache_read_input_tokens ?? rawU.prompt_tokens_details?.cached_tokens;
        if (typeof cr === "number" && Number.isFinite(cr)) cacheReadTokens = cr;
        if (
          typeof rawU.cache_creation_input_tokens === "number" &&
          Number.isFinite(rawU.cache_creation_input_tokens)
        ) {
          cacheWriteTokens = rawU.cache_creation_input_tokens;
        }
        const rt = rawU.completion_tokens_details?.reasoning_tokens;
        if (typeof rt === "number" && Number.isFinite(rt)) reasoningTokens = rt;
        if (typeof chunk.usage.cost === "number" && Number.isFinite(chunk.usage.cost)) {
          streamCost = chunk.usage.cost;
        }
      }
      if (chunk.choices?.[0]?.finish_reason) finishReason = chunk.choices[0].finish_reason;
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) return null;
      if (delta.reasoning_content) {
        reasoningContent += delta.reasoning_content;
        if (pendingKind !== "thought") flushDelta(true);
        pendingKind = "thought";
        pendingText += delta.reasoning_content;
        flushDelta();
      }
      if (delta.content) {
        if (pendingKind !== "text") flushDelta(true);
        pendingKind = "text";
        content += delta.content;
        pendingText += delta.content;
        flushDelta();
      }
      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
          const cur = callMap.get(idx) ?? {
            id: tc.id || `call_${idx}`,
            type: "function" as const,
            function: { name: "", arguments: "" },
          };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.function.name += tc.function.name;
          if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
          callMap.set(idx, cur);
        }
      }
      return null;
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sawChunk = true;
      resetIdle(STREAM_IDLE_MS, false);
      buf += decoder.decode(value, { stream: true });
      let nl = buf.indexOf("\n");
      while (nl !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        nl = buf.indexOf("\n");
        const errRes = processLine(line);
        if (errRes) return errRes;
      }
    }
    if (buf.trim()) {
      const errRes = processLine(buf.trim());
      if (errRes) return errRes;
    }
    flushDelta(true);
    const toolCalls = [...callMap.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
    const streamedReplyChars =
      content.length +
      reasoningContent.length +
      toolCalls.reduce((n, c) => n + c.function.arguments.length, 0);
    const finalStreamCost =
      streamCost > 0
        ? streamCost
        : sawUsage
          ? estimateTurnCostUsd({
              model: resolvedModel,
              inputTokens,
              outputTokens,
              cacheReadTokens,
              cacheWriteTokens,
            })
          : estimateUnreportedCostUsd(resolvedModel, requestChars, streamedReplyChars);
    return {
      ok: true,
      status: res.status,
      errorText: "",
      model: resolvedModel,
      content,
      reasoningContent,
      toolCalls,
      inputTokens,
      outputTokens,
      ...(cacheReadTokens > 0 ? { cacheReadTokens } : {}),
      ...(cacheWriteTokens > 0 ? { cacheWriteTokens } : {}),
      ...(reasoningTokens > 0 ? { reasoningTokens } : {}),
      costUsd: finalStreamCost,
      finishReason,
      usageMissing: !sawUsage,
    };
  } catch (err) {
    if (idleCtrl.signal.aborted && !opts.abortSignal?.aborted) {
      const reason = idleCtrl.signal.reason;
      if (reason instanceof PoolStreamTimeoutError) throw reason;
      throw new PoolStreamTimeoutError(
        sawChunk
          ? `Pool stream timed out after ${Math.round(STREAM_IDLE_MS / 1000)}s of inactivity`
          : `Pool stream timed out after ${Math.round(PRE_TOKEN_IDLE_MS / 1000)}s waiting for first token`,
        !sawChunk,
      );
    }
    throw err;
  } finally {
    clearIdle();
  }
}
