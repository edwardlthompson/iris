/**
 * Scheduled runs on cloud (BUILD_PLAN #27). A schedule with "Run on cloud" on takes a Cloud-mode path: the same route,
 * lock and daily cap as a Cloud-mode prompt. A scheduled run has no phone, so the cap is the one the phone last sent to
 * this PC. It is kept in cloud-cap.json, so it survives a restart. A bot's thread is locked to the path it picks, in
 * memory, and a restart releases the lock, the same as a chat's lock. Switching the job's setting off releases it too.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { classifyPromptForAA, type AaRoutingCategory } from "./benchmark-ladder.js";
import type { AaScores } from "./aa-order.js";
import { CloudChatPaths, chooseCloudForPrompt } from "./cloud-route.js";
import type { LadderModel } from "./model-ladder.js";
import { cloudRemainingUsd } from "./pool-spend-day.js";

/** The file that keeps the cap the phone last sent. It is absent until the phone has sent a Cloud-mode message. */
const CLOUD_CAP_FILE = "cloud-cap.json";

/** Why a scheduled run cannot take a cloud path. The schedule's last summary shows it. */
export const NO_CAP_NOTE =
  "Run on cloud: this PC has not been given the daily cloud cap yet. Use Cloud mode on the phone once, so the cap is kept here.";
const NOT_READY_NOTE =
  "Run on cloud: the cloud models are not loaded yet, so this run did not start.";
const LOCAL_ONLY_NOTE =
  "Run on cloud: this bot is local-only, so its run cannot leave this PC. Turn one of the two off.";

export type CloudCapRecord = { cloudDailyCapUsd: number | null; recordedAt: number };

/** The inputs the cloud choice reads. The host supplies them from the same state a Cloud-mode prompt reads. */
export type ScheduledCloudInputs = {
  /** The funded models, after the owner's switched-off tiers. */
  models: readonly LadderModel[];
  /** The AA scores for a category, or undefined when the ladder has none. */
  scoresFor: (category: AaRoutingCategory | undefined) => AaScores | undefined;
  /** Dollars spent on cloud today, for the daily cap. */
  spentTodayUsd: number;
};

export type ScheduledCloudChoice =
  { ok: true; model: LadderModel; reason: string } | { ok: false; note: string };

let source: (() => Promise<ScheduledCloudInputs>) | null = null;
/** The path each scheduled bot's thread is locked to. */
const scheduledPaths = new CloudChatPaths();

/** Sets where the cloud inputs come from. The host sets it at start-up, from the state a Cloud-mode prompt reads. */
export function setScheduledCloudSource(next: (() => Promise<ScheduledCloudInputs>) | null): void {
  source = next;
}

function irisHomeDir(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * The daily cap a message carries. Undefined for a message that is not in Cloud mode. In Cloud mode the cap is the number
 * the phone sent, or null when there is none (the phone sends no cap when the owner chose no cap).
 */
export function cloudCapFromMessage(msg: unknown): number | null | undefined {
  if (!msg || typeof msg !== "object") return undefined;
  const m = msg as { cloudMode?: unknown; cloudDailyCapUsd?: unknown };
  if (m.cloudMode !== "cloud") return undefined;
  const cap = m.cloudDailyCapUsd;
  return typeof cap === "number" && Number.isFinite(cap) && cap > 0 ? cap : null;
}

/** Keeps the cap from a Cloud-mode message on this PC. A message outside Cloud mode changes nothing. */
export function rememberCloudCap(msg: unknown, now = Date.now()): void {
  const cap = cloudCapFromMessage(msg);
  if (cap === undefined) return;
  const record: CloudCapRecord = { cloudDailyCapUsd: cap, recordedAt: now };
  writeFileSync(join(irisHomeDir(), CLOUD_CAP_FILE), JSON.stringify(record, null, 2), "utf8");
}

/** The cap the phone last sent, or null when this PC has never been sent one (or the file cannot be read). */
export function readCloudCapRecord(): CloudCapRecord | null {
  const file = join(irisHomeDir(), CLOUD_CAP_FILE);
  if (!existsSync(file)) return null;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const cap = raw.cloudDailyCapUsd;
    return {
      cloudDailyCapUsd: typeof cap === "number" && Number.isFinite(cap) && cap > 0 ? cap : null,
      recordedAt: typeof raw.recordedAt === "number" ? raw.recordedAt : 0,
    };
  } catch {
    return null;
  }
}

/**
 * The cloud path for one scheduled run, by the choice a Cloud-mode prompt makes: the cap the phone last sent, the funded
 * cloud models, the AA ladder for the prompt's category, and the thread's lock. The thread locks to the path it picks.
 * A local-only bot never takes a cloud path, and a pinned model is kept only when it is a cloud path.
 */
export async function chooseScheduledCloudRun(input: {
  threadId: string;
  text: string;
  manualId?: string | undefined;
  localOnly?: boolean | undefined;
  /** The lock store. Left out, every scheduled run shares one. */
  paths?: CloudChatPaths | undefined;
}): Promise<ScheduledCloudChoice> {
  if (input.localOnly) return { ok: false, note: LOCAL_ONLY_NOTE };
  const cap = readCloudCapRecord();
  if (!cap) return { ok: false, note: NO_CAP_NOTE };
  if (!source) return { ok: false, note: NOT_READY_NOTE };
  const inputs = await source();
  const paths = input.paths ?? scheduledPaths;
  const category = classifyPromptForAA(input.text).category;
  const choice = chooseCloudForPrompt({
    models: inputs.models,
    category,
    scores: inputs.scoresFor(category),
    remainingUsd: cloudRemainingUsd(cap.cloudDailyCapUsd, inputs.spentTodayUsd),
    lockedId: paths.get(input.threadId),
    manualId: input.manualId,
  });
  if (!choice.ok) return { ok: false, note: choice.note };
  paths.set(input.threadId, choice.pick.model.id);
  return { ok: true, model: choice.pick.model, reason: choice.pick.reason };
}

/**
 * Releases a scheduled thread's cloud path, so its next run on cloud picks afresh. The schedule runner calls it when the
 * job's Run on cloud is off, the same way a Cloud-mode prompt sent outside Cloud mode releases a chat's lock.
 */
export function releaseScheduledCloudPath(threadId: string): void {
  scheduledPaths.release(threadId);
}
