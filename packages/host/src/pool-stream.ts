import { CHAT_ONLY_TOOLS, POOL_TOOLS } from "./pool-tools.js";

export type StreamToolCall = { id: string; function: { name: string; arguments: string } };

export type PoolStepResult = {
  ok: boolean;
  status: number;
  errorText: string;
  model: string;
  content: string;
  toolCalls: StreamToolCall[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** Upstream `finish_reason` (e.g. stop, length); empty when the stream never reported one. */
  finishReason?: string;
  /** True when the stream ended without a usage report. */
  usageMissing?: boolean;
};

// 500 is retried too: LiteLLM returns it when Venice fails, and Venice often answers the next request.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function toolName(tool: unknown): string {
  return (tool as { function?: { name?: string } }).function?.name ?? "";
}
const RETRY_DELAYS_MS = [1500, 4000];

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
  /** Tools added for this call only, such as the bot tools for a bot turn. */
  extraTools?: readonly unknown[] | undefined;
  /** Tool names left out of this call, such as the web tools when a bot's web search is off. */
  omitTools?: readonly string[] | undefined;
  abortSignal?: AbortSignal | undefined;
  onDelta?: ((text: string, kind: "thought" | "text") => void) | undefined;
}): Promise<PoolStepResult> {
  const omit = new Set(opts.omitTools ?? []);
  const activeTools = [
    ...(opts.chatOnly ? CHAT_ONLY_TOOLS : POOL_TOOLS),
    ...(opts.extraTools ?? []),
  ].filter((tool) => !omit.has(toolName(tool)));
  let res!: Response;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const timeout = AbortSignal.timeout(180_000);
    const signal = opts.abortSignal ? AbortSignal.any([opts.abortSignal, timeout]) : timeout;
    res = await fetch(`${opts.base}/v1/chat/completions`, {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        ...(opts.key ? { authorization: `Bearer ${opts.key}` } : {}),
      },
      body: JSON.stringify({
        model: opts.model,
        messages: opts.messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(opts.tools ? { tools: activeTools } : {}),
      }),
    });
    if (!RETRYABLE_STATUS.has(res.status) || attempt === RETRY_DELAYS_MS.length) break;
    await sleepAbortable(RETRY_DELAYS_MS[attempt]!, opts.abortSignal);
  }
  const costHdr = Number(res.headers.get("x-litellm-response-cost") || "0");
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
          tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }>;
        };
        finish_reason?: string | null;
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const msg = json.choices?.[0]?.message;
    return {
      ok: true,
      status: res.status,
      errorText: "",
      model: json.model || opts.model,
      content: typeof msg?.content === "string" ? msg.content : "",
      toolCalls: (msg?.tool_calls || []).map((c, idx) => ({
        id: c.id || `call_${idx}`,
        function: { name: c.function?.name || "", arguments: c.function?.arguments || "" },
      })),
      inputTokens: json.usage?.prompt_tokens ?? 0,
      outputTokens: json.usage?.completion_tokens ?? 0,
      costUsd: costHdr,
      finishReason: json.choices?.[0]?.finish_reason || "",
      usageMissing: !json.usage,
    };
  }

  let resolvedModel = opts.model;
  let content = "";
  let inputTokens = 0;
  let outputTokens = 0;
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

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl = buf.indexOf("\n");
    while (nl !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      nl = buf.indexOf("\n");
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let chunk: {
        model?: string;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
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
        continue;
      }
      if (chunk.model) resolvedModel = chunk.model;
      if (chunk.usage) {
        sawUsage = true;
        inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
        outputTokens = chunk.usage.completion_tokens ?? outputTokens;
      }
      if (chunk.choices?.[0]?.finish_reason) finishReason = chunk.choices[0].finish_reason;
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      if (delta.reasoning_content) {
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
            function: { name: "", arguments: "" },
          };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.function.name += tc.function.name;
          if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
          callMap.set(idx, cur);
        }
      }
    }
  }
  flushDelta(true);
  const toolCalls = [...callMap.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  return {
    ok: true,
    status: res.status,
    errorText: "",
    model: resolvedModel,
    content,
    toolCalls,
    inputTokens,
    outputTokens,
    costUsd: costHdr,
    finishReason,
    usageMissing: !sawUsage,
  };
}
