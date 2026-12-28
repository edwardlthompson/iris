import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type TraceSpan = {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTimeMs: number;
  endTimeMs: number;
  durationMs: number;
  status: "ok" | "error";
  attributes: Record<string, string | number | boolean>;
};

function traceFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "traces.jsonl");
}

function hex(bytes: number): string {
  return randomBytes(bytes).toString("hex");
}

/** Lightweight local OpenTelemetry-shaped span recorder persisted to `~/.iris/traces.jsonl` (A-078). */
export function startTraceSpan(
  name: string,
  attributes: Record<string, string | number | boolean> = {},
  opts?: { traceId?: string; parentSpanId?: string },
): {
  traceId: string;
  spanId: string;
  end: (status?: "ok" | "error", extra?: Record<string, string | number | boolean>) => TraceSpan;
} {
  const traceId = opts?.traceId || hex(16);
  const spanId = hex(8);
  const startTimeMs = Date.now();
  return {
    traceId,
    spanId,
    end(status = "ok", extra = {}) {
      const endTimeMs = Date.now();
      const span: TraceSpan = {
        traceId,
        spanId,
        ...(opts?.parentSpanId ? { parentSpanId: opts.parentSpanId } : {}),
        name,
        startTimeMs,
        endTimeMs,
        durationMs: Math.max(0, endTimeMs - startTimeMs),
        status,
        attributes: { ...attributes, ...extra },
      };
      try {
        appendFileSync(traceFile(), `${JSON.stringify(span)}\n`, "utf8");
      } catch {
        /* telemetry must never break execution */
      }
      return span;
    },
  };
}

export function listRecentTraces(limit = 50): TraceSpan[] {
  const file = traceFile();
  if (!existsSync(file)) return [];
  try {
    return readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-Math.max(1, Math.min(500, limit)))
      .map((line) => JSON.parse(line) as TraceSpan)
      .reverse();
  } catch {
    return [];
  }
}

/** Export recent spans in OTLP/JSON `resourceSpans` shape for Jaeger / Tempo / Langfuse ingestion (A-078). */
export function exportOtlpJson(spans = listRecentTraces(100)): Record<string, unknown> {
  return {
    resourceSpans: [
      {
        resource: {
          attributes: [{ key: "service.name", value: { stringValue: "iris-host" } }],
        },
        scopeSpans: [
          {
            scope: { name: "iris.codebot" },
            spans: spans.map((s) => ({
              traceId: s.traceId,
              spanId: s.spanId,
              ...(s.parentSpanId ? { parentSpanId: s.parentSpanId } : {}),
              name: s.name,
              startTimeUnixNano: String(BigInt(s.startTimeMs) * 1_000_000n),
              endTimeUnixNano: String(BigInt(s.endTimeMs) * 1_000_000n),
              status: { code: s.status === "ok" ? 1 : 2 },
              attributes: Object.entries(s.attributes).map(([key, v]) => ({
                key,
                value:
                  typeof v === "boolean"
                    ? { boolValue: v }
                    : typeof v === "number"
                      ? { doubleValue: v }
                      : { stringValue: v },
              })),
            })),
          },
        ],
      },
    ],
  };
}

/** Optional OTLP/HTTP JSON exporter targeting self-hosted Langfuse / Arize Phoenix (INSP-38). */
export async function exportOtlpHttp(
  endpointUrl: string,
  spans: TraceSpan[] = listRecentTraces(100),
  opts?: { headers?: Record<string, string>; fetchFn?: typeof fetch },
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const url = endpointUrl.trim();
  if (!url) return { ok: false, error: "Empty OTLP endpoint URL." };
  const fetchFn = opts?.fetchFn ?? globalThis.fetch;
  try {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(opts?.headers ?? {}) },
      body: JSON.stringify(exportOtlpJson(spans)),
      signal: AbortSignal.timeout(8_000),
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
