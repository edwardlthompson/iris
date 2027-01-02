/**
 * Post-deploy watch (GAP-07). After a deploy, the host probes the site about once a minute. A run of failed checks marks
 * the watch regressed and queues one proposal. The host never reverts by itself: the revert runs only when the owner sends
 * the confirm message, and it only commits locally, with no push.
 */
import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** The runner ticks every 30 seconds; a watch is probed at most once a minute. */
export const DEPLOY_CHECK_MS = 60_000;
export const DEPLOY_PROBE_TIMEOUT_MS = 10_000;
export const DEPLOY_FAILURES_DEFAULT = 3;
export const DEPLOY_WATCH_CAP = 10;

export type DeployStatus = "watching" | "regressed" | "reverted";

export type DeployWatch = {
  id: string;
  url: string;
  repo?: string | undefined;
  deployedSha?: string | undefined;
  failuresToRegress: number;
  status: DeployStatus;
  failures: number;
  lastCheckedAt?: number | undefined;
  lastResult?: string | undefined;
  createdAt: number;
};

export type Probe = { ok: boolean; note: string };

export type DeployProposal = {
  id: string;
  url: string;
  repo?: string | undefined;
  deployedSha?: string | undefined;
  failures: number;
  text: string;
};

/** Why a URL cannot be watched, or null. Plain http is allowed only for localhost. */
export function checkDeployUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return "The deploy watch needs a full URL.";
  }
  if (u.protocol === "https:") return null;
  if (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
    return null;
  return "The deploy watch needs an https URL, or http for localhost.";
}

function proposalFor(w: DeployWatch): DeployProposal {
  const target = w.deployedSha ? `commit ${w.deployedSha.slice(0, 12)}` : "the deployed commit";
  const where = w.repo ? ` in ${w.repo}` : "";
  return {
    id: w.id,
    url: w.url,
    repo: w.repo,
    deployedSha: w.deployedSha,
    failures: w.failures,
    text: `${w.url} failed ${w.failures} checks in a row. Revert ${target}${where}? Nothing is reverted until you confirm.`,
  };
}

/**
 * The next state for one probe result. A failing run of `failuresToRegress` checks on a watching site regresses it, and
 * that is the only moment a proposal is made, so the owner is asked once. A recovered site goes back to watching.
 */
export function nextDeployWatch(
  w: DeployWatch,
  probe: Probe,
  now: number,
): { watch: DeployWatch; proposal?: DeployProposal } {
  if (w.status === "reverted") return { watch: w };
  const failures = probe.ok ? 0 : w.failures + 1;
  const base: DeployWatch = {
    ...w,
    failures,
    lastCheckedAt: now,
    lastResult: probe.note.slice(0, 200),
  };
  if (probe.ok) {
    return { watch: w.status === "regressed" ? { ...base, status: "watching" } : base };
  }
  if (w.status === "watching" && failures >= w.failuresToRegress) {
    const watch: DeployWatch = { ...base, status: "regressed" };
    return { watch, proposal: proposalFor(watch) };
  }
  return { watch: base };
}

/** One HTTP check. Any status from 200 to 399 passes; a timeout or a network error fails with its reason. */
export async function probeDeploy(
  url: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = DEPLOY_PROBE_TIMEOUT_MS,
): Promise<Probe> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
    });
    try {
      await res.body?.cancel();
    } catch {
      /* the body is not needed */
    }
    return { ok: res.status >= 200 && res.status < 400, note: `HTTP ${res.status}` };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      note: aborted ? "timed out" : err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function deployWatchFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "deploy-watches.json");
}

function isWatch(value: unknown): value is DeployWatch {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.url === "string" &&
    typeof v.failuresToRegress === "number" &&
    typeof v.failures === "number" &&
    typeof v.createdAt === "number" &&
    (v.status === "watching" || v.status === "regressed" || v.status === "reverted")
  );
}

/** The saved watches. A corrupt file throws, so a caller never overwrites it with an empty list. */
export function loadDeployWatches(file: string): DeployWatch[] {
  if (!existsSync(file)) return [];
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed)) throw new Error("deploy-watches.json is not a list.");
  return parsed.filter(isWatch);
}

export function saveDeployWatches(file: string, list: DeployWatch[]): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

export function addDeployWatch(
  file: string,
  input: {
    url: string;
    repo?: string | undefined;
    deployedSha?: string | undefined;
    failuresToRegress?: number | undefined;
  },
  now: number,
  newId: () => string = () => `dw-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
): { watch?: DeployWatch; error?: string } {
  const urlProblem = checkDeployUrl(input.url);
  if (urlProblem) return { error: urlProblem };
  // Check before resolving: resolve() would make a relative path absolute and hide the mistake.
  const rawRepo = input.repo?.trim() ?? "";
  if (rawRepo && !isAbsolute(rawRepo))
    return { error: "The repo must be the absolute path of a folder." };
  const repo = rawRepo ? resolve(rawRepo) : undefined;
  const sha = input.deployedSha?.trim();
  if (sha && !/^[0-9a-f]{7,40}$/i.test(sha))
    return { error: "The commit must be 7 to 40 hex characters." };
  const failures = input.failuresToRegress ?? DEPLOY_FAILURES_DEFAULT;
  if (!Number.isInteger(failures) || failures < 2 || failures > 10) {
    return { error: "A deploy watch regresses after 2 to 10 failed checks." };
  }
  const list = loadDeployWatches(file);
  if (list.length >= DEPLOY_WATCH_CAP)
    return { error: `At most ${DEPLOY_WATCH_CAP} deploy watches.` };
  const watch: DeployWatch = {
    id: newId(),
    url: input.url.trim(),
    repo,
    deployedSha: sha || undefined,
    failuresToRegress: failures,
    status: "watching",
    failures: 0,
    createdAt: now,
  };
  saveDeployWatches(file, [...list, watch]);
  return { watch };
}

export function removeDeployWatch(file: string, id: string): boolean {
  const list = loadDeployWatches(file);
  const next = list.filter((w) => w.id !== id);
  if (next.length === list.length) return false;
  saveDeployWatches(file, next);
  return true;
}

const proposalEvents = new EventEmitter();
proposalEvents.setMaxListeners(20);

/** A watch regressed. The control layer sends it to the phones. */
export function onDeployProposal(listener: (p: DeployProposal) => void): () => void {
  proposalEvents.on("proposal", listener);
  return () => proposalEvents.off("proposal", listener);
}

export function emitDeployProposal(p: DeployProposal): void {
  proposalEvents.emit("proposal", p);
}

/**
 * One pass over the watches that are due. Probes run first, then the results are merged into a fresh read of the file,
 * so a watch added or removed during the probes is not lost. A watch that was reverted meanwhile keeps that status.
 */
export async function tickDeployWatches(
  file: string,
  now: number,
  deps: { probe: (url: string) => Promise<Probe>; onProposal: (p: DeployProposal) => void },
): Promise<void> {
  let list: DeployWatch[];
  try {
    list = loadDeployWatches(file);
  } catch {
    return;
  }
  const updates = new Map<string, DeployWatch>();
  const proposals: DeployProposal[] = [];
  for (const w of list) {
    if (w.status === "reverted") continue;
    if (w.lastCheckedAt !== undefined && now - w.lastCheckedAt < DEPLOY_CHECK_MS) continue;
    const probe = await deps.probe(w.url);
    const out = nextDeployWatch(w, probe, now);
    updates.set(w.id, out.watch);
    if (out.proposal) proposals.push(out.proposal);
  }
  if (updates.size === 0) return;
  let latest: DeployWatch[];
  try {
    latest = loadDeployWatches(file);
  } catch {
    return;
  }
  const merged = latest.map((w) => {
    const update = updates.get(w.id);
    return update && w.status !== "reverted" ? update : w;
  });
  saveDeployWatches(file, merged);
  for (const p of proposals) {
    try {
      deps.onProposal(p);
    } catch {
      /* a listener failure must not stop the pass */
    }
  }
}

export type GitRun = (repo: string, args: string[]) => Promise<string>;

export const defaultGitRun: GitRun = async (repo, args) => {
  const { stdout } = await execFileAsync("git", args, {
    cwd: repo,
    timeout: 60_000,
    windowsHide: true,
  });
  return stdout;
};

/**
 * The owner's confirm. Only a regressed watch with a repo and a commit can be reverted. The revert commits locally and
 * is never pushed. Arguments are fixed, and the commit was checked as hex when the watch was made.
 */
export async function confirmDeployRevert(
  file: string,
  id: string,
  now: number,
  run: GitRun = defaultGitRun,
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const list = loadDeployWatches(file);
  const w = list.find((x) => x.id === id);
  if (!w) return { ok: false, error: "No deploy watch has that id." };
  if (w.status !== "regressed")
    return { ok: false, error: "Only a regressed watch can be reverted." };
  if (!w.repo || !isAbsolute(w.repo))
    return { ok: false, error: "The watch has no repo folder to revert in." };
  if (!w.deployedSha || !/^[0-9a-f]{7,40}$/i.test(w.deployedSha)) {
    return { ok: false, error: "The watch has no commit to revert." };
  }
  try {
    const out = await run(w.repo, ["revert", "--no-edit", w.deployedSha]);
    const after = loadDeployWatches(file).map((x) =>
      x.id === id
        ? {
            ...x,
            status: "reverted" as const,
            lastCheckedAt: now,
            lastResult: "Reverted locally. Not pushed.",
          }
        : x,
    );
    saveDeployWatches(file, after);
    return { ok: true, text: out.trim().slice(0, 400) || "Reverted locally. Not pushed." };
  } catch (err) {
    return { ok: false, error: (err instanceof Error ? err.message : String(err)).slice(0, 400) };
  }
}
