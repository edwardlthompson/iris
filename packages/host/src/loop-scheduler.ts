import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface LoopJobInfo {
  id: string;
  command: string;
  intervalMs: number;
  runs: number;
  lastOutput: string;
  lastRunAt: number | null;
}

interface InternalLoopJob extends LoopJobInfo {
  timer: ReturnType<typeof setInterval>;
}

const loops = new Map<string, InternalLoopJob>();

/** Parse simple intervals like `30s`, `5m`, `1h` into milliseconds (min 5s, max 1h). */
export function parseLoopIntervalMs(raw: string): number {
  const m = /^(\d+)\s*(s|m|h)$/i.exec(String(raw || "").trim());
  if (!m) return 60_000;
  const n = Number(m[1]);
  const unit = m[2]!.toLowerCase();
  const mult = unit === "h" ? 3_600_000 : unit === "m" ? 60_000 : 1_000;
  return Math.max(5_000, Math.min(3_600_000, n * mult));
}

/** Start a cancellable `/loop <interval> <cmd>` job in the locked repo (A-074). */
export function startLoopJob(
  intervalMs: number,
  command: string,
  cwd: string,
  id = `loop-${Date.now()}`,
): LoopJobInfo {
  const safeMs = Math.max(5_000, Math.min(3_600_000, intervalMs));
  stopLoopJob(id);
  const job: InternalLoopJob = {
    id,
    command,
    intervalMs: safeMs,
    runs: 0,
    lastOutput: "",
    lastRunAt: null,
    timer: setInterval(() => {
      job.runs += 1;
      job.lastRunAt = Date.now();
      void execFileAsync(command, {
        cwd,
        shell: true,
        windowsHide: true,
        timeout: Math.min(30_000, safeMs - 500),
      })
        .then(({ stdout, stderr }) => {
          job.lastOutput = `${stdout}${stderr}`.trim().slice(0, 600);
        })
        .catch((err) => {
          job.lastOutput = `ERR: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400);
        });
    }, safeMs),
  };
  job.timer.unref?.();
  loops.set(id, job);
  return {
    id: job.id,
    command: job.command,
    intervalMs: job.intervalMs,
    runs: job.runs,
    lastOutput: job.lastOutput,
    lastRunAt: job.lastRunAt,
  };
}

export function stopLoopJob(id: string): boolean {
  const job = loops.get(id);
  if (!job) return false;
  clearInterval(job.timer);
  loops.delete(id);
  return true;
}

export function listLoopJobs(): LoopJobInfo[] {
  return [...loops.values()].map((j) => ({
    id: j.id,
    command: j.command,
    intervalMs: j.intervalMs,
    runs: j.runs,
    lastOutput: j.lastOutput,
    lastRunAt: j.lastRunAt,
  }));
}

/** Build a compact scriptable `/statusline` summary (context %, spend, branch) (A-074). */
export function formatStatusline(input: {
  branch: string;
  estContextTokens: number;
  maxContextTokens?: number;
  daySpendUsd: number;
  activeLoops?: number;
}): string {
  const max = Math.max(1000, input.maxContextTokens ?? 200_000);
  const pct = Math.min(100, Math.round((input.estContextTokens / max) * 100));
  const loopsPart = input.activeLoops ? ` · loops:${input.activeLoops}` : "";
  return `${input.branch || "detached"} · ctx:${pct}% (${input.estContextTokens.toLocaleString()}t) · $${input.daySpendUsd.toFixed(2)}${loopsPart}`;
}
