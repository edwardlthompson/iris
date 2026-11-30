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
    const { stdout } = await execFileAsync(agy, args, {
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

export async function readAntigravityQuotaCli(
  agyPath = "agy",
  run: RunAgy = defaultRun,
): Promise<UsageResult> {
  const now = Date.now();
  const usage = await run(agyPath, ["-p", "/usage", "--output-format", "json"]);
  if (usage.code !== 0 && !usage.stdout.trim()) {
    return {
      ok: false,
      product: "antigravity",
      method: "agy",
      at: now,
      reason: "agy /usage could not run (is Antigravity CLI installed and signed in?)",
    };
  }
  const base = parseAgyUsage(usage.stdout, now);
  if (!base.ok) return base;
  const creditsOut = await run(agyPath, ["-p", "/credits", "--output-format", "json"]);
  return { ...base, credits: parseCredits(creditsOut.stdout) };
}
