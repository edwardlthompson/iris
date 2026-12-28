import type { z } from "zod";

/**
 * Structured output helper & JSON-Schema response_format builder (INSP-11).
 * Inspired by `dottxt-ai/outlines` & `guidance-ai/guidance` for local `llama.cpp` & triage calls.
 */

export function extractJsonObject(raw: string): string | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const candidate = (fenced?.[1] ?? raw).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  return candidate.slice(start, end + 1);
}

export function parseStructuredOutput<T>(
  raw: string,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; error: string } {
  const jsonText = extractJsonObject(raw);
  if (!jsonText) return { ok: false, error: "No JSON object found in model output." };
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    const result = schema.safeParse(parsed);
    if (!result.success) {
      return { ok: false, error: result.error.issues.map((i) => i.message).join("; ") };
    }
    return { ok: true, data: result.data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function buildJsonSchemaResponseFormat(
  name: string,
  jsonSchema: Record<string, unknown>,
): Record<string, unknown> {
  return {
    type: "json_schema",
    json_schema: { name, strict: true, schema: jsonSchema },
  };
}
