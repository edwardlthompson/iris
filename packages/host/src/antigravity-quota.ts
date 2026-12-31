import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { minimalEnv } from "@iris/adapter-acp";
import { z } from "zod";
import { execCliSafe } from "./exec-cli-safe.js";

/**
 * Antigravity's own quota, read with its CLI: `agy -p "/usage"`. The command makes no model call, and the
 * CLI uses the login it already has, so Iris never handles the Google credentials. Iris reads it at most
 * once in ten minutes, and stops for good if the command ever starts a model turn.
 */

export type RunResult = { code: number | null; stdout: string };
export type RunAgy = (agy: string, args: string[]) => Promise<RunResult>;

export type AgQuotaGroup = {
  id: "agy-gemini" | "agy-claude";
  label: string;
  h5Left: number | null;
  d7Left: number | null;
  reset5h: string | null;
  reset7d: string | null;
};

export type AgQuota = { at: number; groups: AgQuotaGroup[]; credits: number | null };
export type AgQuotaResult =
  { ok: true; quota: AgQuota } | { ok: false; reason: string; at: number };

const TEN_MINUTES = 10 * 60_000;

const UsageSchema = z.object({
  num_turns: z.number(),
  command: z.object({
    data: z
      .object({
        groups: z.array(
          z.object({
            name: z.string(),
            buckets: z.array(
              z.object({
                window: z.string(),
                remaining_fraction: z.number().optional(),
                reset_time: z.string().optional(),
              }),
            ),
          }),
        ),
      })
      .optional(),
  }),
});

const CreditsSchema = z.object({
  num_turns: z.number(),
  command: z.object({ data: z.object({ remaining_credits: z.number() }).optional() }),
});

/** "4h 41m", "3d 9h", "38m", or "now" once the reset has passed. */
export function resetLabel(iso: string | undefined, now: number): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return "now";
  const mins = Math.floor(ms / 60_000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins % 60}m`;
  return `${mins}m`;
}

function groupOf(name: string): { id: AgQuotaGroup["id"]; label: string } | null {
  if (/gemini/i.test(name)) return { id: "agy-gemini", label: "Gemini" };
  if (/claude|gpt/i.test(name)) return { id: "agy-claude", label: "Claude/GPT" };
  return null;
}

type Parsed =
  { ok: true; groups: AgQuotaGroup[] } | { ok: false; reason: string; modelTurn: boolean };

export function parseUsageOutput(stdout: string, now: number): Parsed {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return { ok: false, reason: "the usage output was not JSON", modelTurn: false };
  }
  const parsed = UsageSchema.safeParse(raw);
  if (!parsed.success)
    return { ok: false, reason: "the usage output had an unexpected shape", modelTurn: false };
  if (parsed.data.num_turns > 0) {
    return { ok: false, reason: "the usage command started a model turn", modelTurn: true };
  }
  const groups: AgQuotaGroup[] = [];
  for (const g of parsed.data.command.data?.groups ?? []) {
    const id = groupOf(g.name);
    if (!id) continue;
    const group: AgQuotaGroup = { ...id, h5Left: null, d7Left: null, reset5h: null, reset7d: null };
    for (const b of g.buckets) {
      // A bucket with no reset time is not a reading. CLI 1.6.6 reports the Claude and GPT buckets as a fixed 100% like
      // this, with no reset, so their figure is left out rather than shown as full.
      const pct =
        typeof b.remaining_fraction === "number" && b.reset_time
          ? Math.max(0, Math.min(100, b.remaining_fraction * 100))
          : null;
      if (b.window === "5h") {
        group.h5Left = pct;
        group.reset5h = resetLabel(b.reset_time, now);
      }
      if (b.window === "weekly") {
        group.d7Left = pct;
        group.reset7d = resetLabel(b.reset_time, now);
      }
    }
    groups.push(group);
  }
  if (groups.length === 0)
    return { ok: false, reason: "no Gemini or Claude group in the usage output", modelTurn: false };
  return { ok: true, groups };
}

/** Runs the command with a scratch folder and the CLI's own login, safely wrapping Windows .cmd shims. */
export const runAgy: RunAgy = async (agy, args) => {
  const cwd = join(tmpdir(), "iris-agy-quota");
  mkdirSync(cwd, { recursive: true });
  const res = await execCliSafe(agy, args, {
    cwd,
    env: minimalEnv(),
    timeoutMs: 25_000,
    maxChars: 1_000_000,
  });
  const code = res.timedOut || res.error ? 1 : (res.code ?? 1);
  return { code, stdout: res.stdout };
};

export function createAntigravityQuota(opts: { run: RunAgy; now?: () => number; ttlMs?: number }) {
  const now = opts.now ?? Date.now;
  const ttl = opts.ttlMs ?? TEN_MINUTES;
  const cache = new Map<string, { at: number; result: AgQuotaResult }>();
  let stopped: string | null = null;

  async function runOrNull(agy: string, args: string[]): Promise<RunResult | null> {
    try {
      return await opts.run(agy, args);
    } catch {
      return null;
    }
  }

  async function credits(agy: string): Promise<number | null> {
    const r = await runOrNull(agy, ["-p", "/credits", "--output-format", "json"]);
    if (!r || r.code !== 0) return null;
    let raw: unknown;
    try {
      raw = JSON.parse(r.stdout);
    } catch {
      return null;
    }
    const parsed = CreditsSchema.safeParse(raw);
    if (!parsed.success) return null;
    if (parsed.data.num_turns > 0) {
      stopped = "the credits command started a model turn; Iris stopped calling it";
      return null;
    }
    return parsed.data.command.data?.remaining_credits ?? null;
  }

  return async function read(agy: string): Promise<AgQuotaResult> {
    const t = now();
    if (stopped) return { ok: false, reason: stopped, at: t };
    // One install has one answer, however its path is spelled.
    const key = resolve(agy);
    const hit = cache.get(key);
    if (hit && t - hit.at < ttl) return hit.result;

    // Antigravity CLI 1.5.22+ supports `agy usage --json`; fall back to `-p /usage --output-format json` on older CLIs.
    let usage = await runOrNull(agy, ["usage", "--json"]);
    if (!usage || usage.code !== 0 || !parseUsageOutput(usage.stdout, t).ok) {
      const legacy = await runOrNull(agy, ["-p", "/usage", "--output-format", "json"]);
      if (legacy) usage = legacy;
    }
    let result: AgQuotaResult;
    if (!usage) {
      result = { ok: false, reason: "the usage command could not run", at: t };
    } else if (usage.code !== 0) {
      result = { ok: false, reason: `the usage command exited with code ${usage.code}`, at: t };
    } else {
      const parsed = parseUsageOutput(usage.stdout, t);
      if (!parsed.ok) {
        if (parsed.modelTurn)
          stopped = "the usage command started a model turn; Iris stopped calling it";
        result = { ok: false, reason: parsed.reason, at: t };
      } else {
        result = { ok: true, quota: { at: t, groups: parsed.groups, credits: await credits(agy) } };
      }
    }
    cache.set(key, { at: t, result });
    return result;
  };
}

const shared = createAntigravityQuota({ run: runAgy });

/** The Antigravity quota from its CLI, read at most once in ten minutes for each install. */
export function readAntigravityQuota(agy: string): Promise<AgQuotaResult> {
  return shared(agy);
}
