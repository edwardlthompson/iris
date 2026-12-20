import { LIMIT_COOLDOWN_MS, limitKindOf } from "./cli-usage.js";
import type { LadderModel, Quota } from "./model-ladder.js";
import {
  classifyQuotaText,
  QuotaLimitError,
  quotaFailureFromError,
  type QuotaFailureKind,
} from "./quota-failure.js";
import { ClaudeRunError } from "./claude-failure.js";
import { checkCliReply, quotaGroupIds } from "./quota-hold.js";
import { ERROR_REPLY, tokenHandoffPrompt, type TokenHandoff } from "./token-handoff.js";

/** A normal reply may mention limits. Only a short one is read as the limit itself. */
const SHORT_REPLY = 600;

/**
 * What to do when the model that just ran cannot finish because its quota or token limit is spent.
 * `prompt` is set only when work already started: it repeats the original request and tells the next
 * model to finish it. When nothing ran, `prompt` is null and the caller keeps the prompt it already sent.
 */
export type QuotaSwitch = {
  kind: QuotaFailureKind;
  resume: boolean;
  holdIds: string[];
  retryAt: number;
  note: string;
  handoffs: TokenHandoff[];
  prompt: string | null;
};

export type QuotaSwitchInput = {
  text: string;
  stopReason?: string;
  ranTools: boolean;
  pick: LadderModel;
  quota: Quota;
  now: number;
  original: string;
  handoffs: TokenHandoff[];
};

type Hit = {
  kind: QuotaFailureKind;
  retryAt?: number;
  partial: string;
  resume: boolean;
  holdIds?: string[];
};

/** The switch for a finished reply, or null when the reply is a real answer. */
export function planQuotaSwitch(input: QuotaSwitchInput): QuotaSwitch | null {
  if (input.pick.leg === "ollama") return null;
  const notice = checkCliReply({
    text: input.text,
    ranTools: input.ranTools,
    pick: input.pick,
    quota: input.quota,
    now: input.now,
  });
  if (notice.kind !== "answer") {
    return assemble(input, {
      kind: "credits",
      retryAt: notice.retryAt,
      partial: input.text,
      resume: notice.kind === "report",
      holdIds: notice.holdIds,
    });
  }
  const stopHit = input.stopReason ? classifyQuotaText("", input.stopReason, input.now) : null;
  const trimmed = input.text.trim();
  // A short reply counts only when it reads as a provider error. A finished answer that mentions "429" does not.
  const textHit =
    trimmed.length > 0 && trimmed.length < SHORT_REPLY && ERROR_REPLY.test(trimmed)
      ? classifyQuotaText(trimmed, "", input.now)
      : null;
  if (!stopHit && !textHit) return null;
  const kind: QuotaFailureKind =
    stopHit?.kind === "credits" || textHit?.kind === "credits" ? "credits" : "tokens";
  const retryAt = textHit?.retryAt ?? stopHit?.retryAt;
  return assemble(input, {
    kind,
    partial: trimmed || input.stopReason || "",
    resume: input.ranTools || kind === "tokens",
    ...(retryAt === undefined ? {} : { retryAt }),
  });
}

/** The same switch for a thrown provider error, or null when another leg must not take the prompt. */
export function planQuotaSwitchFromError(
  err: unknown,
  input: Omit<QuotaSwitchInput, "text" | "stopReason" | "ranTools">,
): QuotaSwitch | null {
  if (input.pick.leg === "ollama") return null;
  const fail = quotaFailureFromError(err);
  if (!fail) return null;
  // Claude and the pool report how many tools ran. Any other error does not, so the next model
  // finishes from the repo instead of starting the prompt over.
  const counted = err instanceof QuotaLimitError || err instanceof ClaudeRunError;
  const resume = fail.toolUses > 0 || fail.kind === "tokens" || !counted;
  return assemble(
    { ...input, text: fail.partial, ranTools: fail.toolUses > 0 },
    {
      kind: fail.kind,
      partial: fail.partial,
      resume,
      ...(fail.retryAt === undefined ? {} : { retryAt: fail.retryAt }),
    },
  );
}

function assemble(input: QuotaSwitchInput, hit: Hit): QuotaSwitch {
  // A token stop is per request, so only this model waits, and only briefly. A spent quota holds its whole group.
  const cooldown =
    hit.kind === "tokens" || limitKindOf(hit.partial) === "rate"
      ? LIMIT_COOLDOWN_MS.rate
      : LIMIT_COOLDOWN_MS.exhausted;
  const retryAt = hit.retryAt ?? input.now + cooldown;
  const grouped =
    hit.holdIds ??
    (hit.kind === "tokens" ? [input.pick.id] : quotaGroupIds(input.pick, input.quota));
  const holdIds = grouped.length ? grouped : [input.pick.id];
  const handoffs = hit.resume
    ? [...input.handoffs, { from: input.pick.label, partial: hit.partial }]
    : input.handoffs;
  const why = hit.kind === "credits" ? "quota" : "tokens";
  const prompt = hit.resume ? tokenHandoffPrompt(input.original, handoffs, why) : null;
  const until = new Date(retryAt).toLocaleString();
  const note = hit.resume
    ? `${input.pick.label} hit its ${hit.kind === "credits" ? "quota" : "token"} limit. The next model will finish the original prompt.`
    : `${input.pick.label} is out of quota until ${until}, so the prompt moves to the next model.`;
  return { kind: hit.kind, resume: hit.resume, holdIds, retryAt, note, handoffs, prompt };
}
