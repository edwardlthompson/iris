import { LIMIT_COOLDOWN_MS } from "./cli-usage.js";
import { ladderInventory, type LadderModel, type Quota } from "./model-ladder.js";

/**
 * A reply that only says a model's quota is spent, such as Antigravity's "⚠ Third-party quota reached.
 * ... Resets in 129h49m5s." Such a reply is not an answer. The models that share the quota are held
 * until it resets, and when no tool ran, the prompt goes on to the next model in the ladder.
 */

const NOTICE_CHARS = 300;
const MINUTE_MS = 60_000;
const QUOTA_SPENT =
  /\b(?:quota (?:reached|exceeded|exhausted)|usage limit (?:reached|exceeded)|(?:hit|reached) (?:your|the) (?:[a-z0-9-]+ ){0,3}(?:limit|cap)|(?:5-hour|5h|weekly|daily|monthly) (?:limit|quota)|spending cap|(?:free|pro)_user_usage_limit)\b/i;
const RESET_IN =
  /\bresets? in\s+(?:(\d+)\s*d\s*)?(?:(\d+)\s*h\s*)?(?:(\d+)\s*m\s*)?(?:(\d+)\s*s)?/i;

export type QuotaNotice = { retryAt: number };

/**
 * The time a quota notice says the quota returns, or null when the reply is not a notice. A notice is short,
 * says the quota is spent, and is marked by a warning sign or by "please switch to". Without a reset time it
 * waits the default cooldown.
 */
export function quotaNoticeIn(text: string, now: number): QuotaNotice | null {
  // The CLIs can put a line of text before the notice, so the notice is the last paragraph of the reply.
  const paragraphs = text.trim().split(/\n\s*\n/);
  const flat = (paragraphs[paragraphs.length - 1] ?? "").trim();
  if (flat.length === 0 || flat.length > NOTICE_CHARS) return null;
  // A reset time is as good a mark as the warning sign: the CLIs do not always print the sign.
  const marked =
    flat.startsWith("⚠") || /please switch to /i.test(flat) || /\bresets? in\b/i.test(flat);
  if (!marked || !QUOTA_SPENT.test(flat)) return null;
  const m = RESET_IN.exec(flat);
  const hours = Number(m?.[1] ?? 0) * 24 + Number(m?.[2] ?? 0);
  const ms = (hours * 60 + Number(m?.[3] ?? 0)) * MINUTE_MS + Number(m?.[4] ?? 0) * 1000;
  return { retryAt: now + (ms > 0 ? ms : LIMIT_COOLDOWN_MS.exhausted) };
}

/** Every row of the ladder on this model's leg and quota, the model included. */
export function quotaGroupIds(model: LadderModel, quota: Quota): string[] {
  return ladderInventory(quota)
    .filter((row) => row.leg === model.leg && (model.leg === "pool" || row.quota === model.quota))
    .map((row) => row.id);
}

export type CliReplyCheck =
  | { kind: "answer" }
  | { kind: "retry"; holdIds: string[]; retryAt: number; note: string }
  | { kind: "report"; holdIds: string[]; retryAt: number; note: string };

/**
 * What a finished command-line reply means. A quota notice is not an answer. With no tool run, the next model
 * takes the same prompt. Once a tool has run, the notice is still not the answer: the next model finishes the
 * original prompt from the work already in the repo.
 */
export function checkCliReply(input: {
  text: string;
  ranTools: boolean;
  pick: LadderModel;
  quota: Quota;
  now: number;
}): CliReplyCheck {
  const notice = quotaNoticeIn(input.text, input.now);
  if (!notice) return { kind: "answer" };
  const holdIds = quotaGroupIds(input.pick, input.quota);
  const until = new Date(notice.retryAt).toLocaleString();
  if (input.ranTools) {
    return {
      kind: "report",
      holdIds,
      retryAt: notice.retryAt,
      note: `${input.pick.label} is out of quota until ${until}. The next model will finish the original prompt.`,
    };
  }
  return {
    kind: "retry",
    holdIds,
    retryAt: notice.retryAt,
    note: `${input.pick.label} is out of quota until ${until}, so the prompt moves to the next model.`,
  };
}
