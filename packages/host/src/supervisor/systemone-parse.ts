import { applyBoxPresenceInvariant } from "./systemone-fallback.js";
import {
  loadJevCapabilities,
  type SystemOneAnswer,
  type SystemOneQuestion,
} from "./systemone-types.js";

export function resolveJevModel(requested: string | undefined): string {
  const caps = loadJevCapabilities();
  const aliasResolved = requested
    ? ((caps.aliases as Record<string, string>)[requested] ?? requested)
    : undefined;
  const known = new Set(caps.models.map((m) => m.id));
  if (aliasResolved && known.has(aliasResolved)) return aliasResolved;
  return caps.freeDefaultModel;
}

export function validateSystemOneBatch(questions: readonly SystemOneQuestion[]): void {
  const caps = loadJevCapabilities();
  if (questions.length === 0 || questions.length > caps.limits.maxQuestions) {
    throw new Error(
      `SystemOne batch must have 1..${caps.limits.maxQuestions} questions (got ${questions.length})`,
    );
  }
  const allowedTypes = new Set<string>(caps.questionTypes);
  for (const q of questions) {
    if (!allowedTypes.has(q.type))
      throw new Error(`Unsupported SystemOne question type: ${q.type}`);
    if (
      q.type === "choice" &&
      (q.choices.length < 2 || q.choices.length > caps.limits.maxChoices)
    ) {
      throw new Error(`Choice question "${q.id}" must have 2..${caps.limits.maxChoices} choices`);
    }
  }
}

export function parseSystemOneAnswers(
  raw: Record<string, unknown>,
  questions: readonly SystemOneQuestion[],
): Record<string, SystemOneAnswer> {
  const out: Record<string, SystemOneAnswer> = {};
  const map = (raw.answers && typeof raw.answers === "object" ? raw.answers : raw) as Record<
    string,
    unknown
  >;
  for (const q of questions) {
    const item = (map[q.id] ?? {}) as Record<string, unknown>;
    if (q.type === "choice") {
      const val =
        typeof item.value === "string" && q.choices.includes(item.value)
          ? item.value
          : (q.choices[0] ?? "");
      const conf = Number.isFinite(Number(item.confidence))
        ? Math.max(0, Math.min(1, Number(item.confidence)))
        : 0.7;
      out[q.id] = { id: q.id, type: "choice", value: val, confidence: conf };
    } else if (q.type === "score") {
      const val = Number.isFinite(Number(item.value))
        ? Math.max(0, Math.min(100, Number(item.value)))
        : 50;
      const conf = Number.isFinite(Number(item.confidence))
        ? Math.max(0, Math.min(1, Number(item.confidence)))
        : 0.7;
      out[q.id] = { id: q.id, type: "score", value: val, confidence: conf };
    } else if (q.type === "noul") {
      const prob = Number.isFinite(Number(item.probability ?? item.p ?? item.value))
        ? Math.max(0, Math.min(1, Number(item.probability ?? item.p ?? item.value)))
        : 0.5;
      out[q.id] = { id: q.id, type: "noul", probability: prob, value: prob >= 0.5 };
    } else {
      const b = Array.isArray(item.bounds ?? item.box)
        ? ((item.bounds ?? item.box) as unknown[])
        : null;
      const coords =
        b && b.length === 4 && b.every((n) => Number.isFinite(Number(n)))
          ? ([Number(b[0]), Number(b[1]), Number(b[2]), Number(b[3])] as [
              number,
              number,
              number,
              number,
            ])
          : null;
      out[q.id] = { id: q.id, type: "box", present: Boolean(coords), bounds: coords };
    }
  }
  applyBoxPresenceInvariant(out, questions);
  return out;
}
