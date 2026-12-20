import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { resetLabel, type UsageResult } from "./types.js";

const execFileAsync = promisify(execFile);

const UsageSchema = z.object({
  num_turns: z.number(),
  command: z.object({
    data: z
      .object({
        groups: z
          .array(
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
          )
          .optional(),
      })
      .optional(),
  }),
});

const CreditsSchema = z.object({
  num_turns: z.number(),
  command: z.object({ data: z.object({ remaining_credits: z.number() }).optional() }),
});

export type RunAgy = (
  agy: string,
  args: string[],
) => Promise<{ code: number | null; stdout: string }>;

const defaultRun: RunAgy = async (agy, args) => {
  try {
    const trimmed = agy.trim();
    const lower = trimmed.toLowerCase();
    const useCmd =
      process.platform === "win32" && !lower.endsWith(".exe") && !lower.endsWith(".com");
    const file = useCmd ? "cmd.exe" : trimmed;
    const callArgs = useCmd ? ["/d", "/c", trimmed, ...args] : args;
    const { stdout } = await execFileAsync(file, callArgs, {
      windowsHide: true,
      encoding: "utf8",
      timeout: 20_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    return { code: 0, stdout: String(stdout) };
  } catch (err) {
    const e = err as { code?: number; stdout?: string };
    return { code: typeof e.code === "number" ? e.code : 1, stdout: String(e.stdout ?? "") };
  }
};

function fracLeft(n: number | undefined): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n * 100)));
}

/** Parse `agy -p /usage` JSON into a single meter (first group with buckets). */
export function parseAgyUsage(stdout: string, now: number): UsageResult {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return {
      ok: false,
      product: "antigravity",
      method: "agy",
      at: now,
      reason: "Antigravity usage output was not JSON",
    };
  }
  const parsed = UsageSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      product: "antigravity",
      method: "agy",
      at: now,
      reason: "Antigravity usage output had an unexpected shape",
    };
  }
  if (parsed.data.num_turns > 0) {
    return {
      ok: false,
      product: "antigravity",
      method: "agy",
      at: now,
      reason: "Antigravity usage command started a model turn",
    };
  }
  let h5Left: number | null = null;
  let d7Left: number | null = null;
  let reset5h: string | null = null;
  let reset7d: string | null = null;
  for (const g of parsed.data.command.data?.groups ?? []) {
    for (const b of g.buckets) {
      if (/5.?h|hour/i.test(b.window)) {
        h5Left = fracLeft(b.remaining_fraction);
        reset5h = resetLabel(b.reset_time, now);
      }
      if (/7.?d|week|day/i.test(b.window)) {
        d7Left = fracLeft(b.remaining_fraction);
        reset7d = resetLabel(b.reset_time, now);
      }
    }
    if (h5Left !== null || d7Left !== null) break;
  }
  if (h5Left === null && d7Left === null) {
    return {
      ok: false,
      product: "antigravity",
      method: "agy",
      at: now,
      reason: "Antigravity usage had no recognizable quota buckets",
    };
  }
  return {
    ok: true,
    product: "antigravity",
    method: "agy",
    at: now,
    email: null,
    h5Left,
    d7Left,
    reset5h,
    reset7d,
    credits: null,
    detail: null,
  };
}

function parseCredits(stdout: string): number | null {
  try {
    const c = CreditsSchema.safeParse(JSON.parse(stdout));
    if (!c.success || c.data.num_turns > 0) return null;
    return c.data.command.data?.remaining_credits ?? null;
  } catch {
    return null;
  }
}

/** The first Antigravity CLI whose print-mode launches stop resuming unrelated interrupted conversations (its 1.5.24 release). */
export const AGY_MIN_VERSION = "1.5.24";

/** The first Antigravity CLI whose `agy acp` no longer resumes unrelated conversations at startup (its 1.5.28 release). */
export const AGY_ACP_MIN_VERSION = "1.5.28";

/** The CLI version in `agy --version` output when it is older than `min`, else null. No version in the output means null. */
function olderVersion(versionOutput: string, min: string): string | null {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(versionOutput);
  if (!found) return null;
  const have = [Number(found[1]), Number(found[2]), Number(found[3])];
  const need = min.split(".").map(Number);
  const at = have.findIndex((n, i) => n !== (need[i] ?? 0));
  const older = at !== -1 && (have[at] ?? 0) < (need[at] ?? 0);
  return older ? have.join(".") : null;
}

/**
 * A warning when the Antigravity CLI is older than AGY_MIN_VERSION, from the output of `agy --version`. Null when the CLI is
 * new enough, and when the output holds no version, since the caller already reports a CLI that cannot run.
 */
export function agyVersionWarning(versionOutput: string): string | null {
  const have = olderVersion(versionOutput, AGY_MIN_VERSION);
  if (!have) return null;
  return `Antigravity CLI ${have} is older than ${AGY_MIN_VERSION}. Before ${AGY_MIN_VERSION}, a print-mode launch could resume unrelated interrupted conversations in the background. Update the CLI.`;
}

/**
 * A warning when the CLI is older than AGY_ACP_MIN_VERSION: its `agy acp`, which Iris starts for each prompt, can resume
 * unrelated interrupted conversations at startup and race the session Iris asks to resume.
 */
export function agyAcpVersionWarning(versionOutput: string): string | null {
  const have = olderVersion(versionOutput, AGY_ACP_MIN_VERSION);
  if (!have) return null;
  return `Antigravity CLI ${have} is older than ${AGY_ACP_MIN_VERSION}. Before ${AGY_ACP_MIN_VERSION}, agy acp can resume unrelated conversations at startup. Update the CLI before using the Antigravity leg.`;
}

/**
 * Reads the quota from `agy usage --json`, which is not print mode. Print mode (`agy -p /usage`) is only the fallback for a
 * CLI without that command. Credits still come from `agy -p /credits`, because Antigravity 1.5.25 has no credits command.
 */
export async function readAntigravityQuotaCli(
  agyPath = "agy",
  run: RunAgy = defaultRun,
): Promise<UsageResult> {
  const now = Date.now();
  const primary = await run(agyPath, ["usage", "--json"]);
  let base: UsageResult | null = primary.stdout.trim() ? parseAgyUsage(primary.stdout, now) : null;
  if (!base || !base.ok) {
    const legacy = await run(agyPath, ["-p", "/usage", "--output-format", "json"]);
    if (legacy.code !== 0 && !legacy.stdout.trim()) {
      return {
        ok: false,
        product: "antigravity",
        method: "agy",
        at: now,
        reason: "agy usage could not run (is Antigravity CLI installed and signed in?)",
      };
    }
    base = parseAgyUsage(legacy.stdout, now);
  }
  if (!base.ok) return base;
  const creditsOut = await run(agyPath, ["-p", "/credits", "--output-format", "json"]);
  return { ...base, credits: parseCredits(creditsOut.stdout) };
}
