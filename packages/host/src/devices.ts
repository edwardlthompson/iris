import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { proofMatches } from "@iris/relay-core";
import { irisHome } from "./iris-home.js";
import { jsonArray, readStateFile } from "./state-file.js";

export type DeviceRecord = { token: string; pairedAt: string; lastSeenAt?: string; label?: string };

/** A phone already seen within this window is not written again, so an active phone does not rewrite the list each time. */
export const SEEN_WRITE_EVERY_MS = 10 * 60_000;

function devicesFile(file = join(irisHome(), "devices.json")): string {
  return file;
}

/**
 * Every read and write of one file runs through this queue, one after another. Two pairings that overlap would otherwise
 * each read the same list and each write back only its own token (Dec 2026: 25 pairings at once kept 1).
 */
const queues = new Map<string, Promise<unknown>>();
function serialized<T>(file: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(file) ?? Promise.resolve();
  const run = previous.then(task, task);
  queues.set(
    file,
    run.catch(() => undefined),
  );
  return run;
}

/** The copy kept beside the list: the list as it stood before its last write. */
function backupOf(file: string): string {
  return `${file}.bak`;
}

/**
 * Rule R-02 still holds: a damaged list is kept aside, never read as empty. The last good copy is read in its place, so a
 * single damaged file cannot make every paired phone fail at once (the list held the only record of each token).
 */
async function readDevices(file: string): Promise<DeviceRecord[]> {
  const list = readStateFile<DeviceRecord[] | null>(file, null, (text) =>
    jsonArray<DeviceRecord>(text),
  );
  if (list) return list;
  return (
    readStateFile<DeviceRecord[] | null>(backupOf(file), null, (text) =>
      jsonArray<DeviceRecord>(text),
    ) ?? []
  );
}

/** Moves a finished temporary file over its target. Windows can refuse while another program has the file open, so it tries again. */
async function replaceFile(temp: string, target: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(temp, target);
      return;
    } catch (err) {
      if (attempt >= 5) {
        await unlink(temp).catch(() => undefined);
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
    }
  }
}

/** Copies the list as it stands to the backup, when it is a usable list. A damaged list is not copied over the good backup. */
async function keepBackup(file: string): Promise<void> {
  let current: string;
  try {
    current = await readFile(file, "utf8");
    jsonArray(current);
  } catch {
    return;
  }
  const temp = `${backupOf(file)}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temp, current, "utf8");
  await replaceFile(temp, backupOf(file));
}

/**
 * Writes the whole list through a temporary file and a rename, so a reader never sees half a list. Windows can refuse a
 * rename while another program has the file open, so the rename is tried again a few times before giving up.
 */
async function writeDevices(file: string, list: DeviceRecord[]): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  // The backup is best effort: a failure to copy it must not stop the pairing that is being saved.
  await keepBackup(file).catch(() => undefined);
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temp, JSON.stringify(list), "utf8");
  await replaceFile(temp, file);
}

/** When a phone was last active: its last sighting if it has one, else when it paired. */
function activityMs(record: DeviceRecord): number {
  const at = Date.parse(record.lastSeenAt ?? record.pairedAt);
  return Number.isFinite(at) ? at : 0;
}

/** The token of every paired phone, in the order they were paired. */
export async function pairedTokens(file?: string): Promise<string[]> {
  return (await readDevices(file ?? devicesFile())).map((d) => d.token);
}

/**
 * Every paired phone's token, the phone seen most recently first. The publisher keeps the front of this list, so the
 * phones in use stay reachable through the tunnel.
 */
export async function pairedTokensByRecency(file?: string): Promise<string[]> {
  const list = await readDevices(file ?? devicesFile());
  return [...list].sort((a, b) => activityMs(b) - activityMs(a)).map((d) => d.token);
}

/** Remember a phone so it can reconnect without the 6-digit code. The label is the name the PC's Devices list shows. */
export async function issueDeviceToken(file?: string, label?: unknown): Promise<string> {
  const path = file ?? devicesFile();
  const token = randomBytes(16).toString("hex");
  const now = new Date().toISOString();
  await serialized(path, async () => {
    const list = await readDevices(path);
    list.push({ token, pairedAt: now, lastSeenAt: now, label: cleanLabel(label) });
    await writeDevices(path, list);
  });
  return token;
}

/** A device label: plain text with no control characters, at most 60 characters, and "Phone" when empty. */
export function cleanLabel(raw: unknown): string {
  const plain = typeof raw === "string" ? Array.from(raw).filter(isPrintable).join("") : "";
  const text = plain.trim();
  return text ? Array.from(text).slice(0, 60).join("") : "Phone";
}

/** Anything from a space up, except the delete character: control characters are below 0x20, and DEL is 0x7f. */
function isPrintable(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 0x20 && code !== 0x7f;
}

/** The id a phone is known by on the PC: a hash of its token, so the device list never shows a token. */
export function deviceIdOf(token: string): string {
  return createHash("sha256").update(token).digest("hex").slice(0, 16);
}

/** What the PC's Devices list shows for one paired phone. It holds no token. */
export interface DeviceSummary {
  id: string;
  label: string;
  pairedAt: string;
  lastSeenAt: string;
}

function summarize(record: DeviceRecord): DeviceSummary {
  return {
    id: deviceIdOf(record.token),
    label: cleanLabel(record.label),
    pairedAt: record.pairedAt,
    lastSeenAt: record.lastSeenAt ?? record.pairedAt,
  };
}

/** Every paired phone, the most recently paired first. */
export async function listDeviceRecords(file?: string): Promise<DeviceSummary[]> {
  const list = await readDevices(file ?? devicesFile());
  return list.map(summarize).sort((a, b) => Date.parse(b.pairedAt) - Date.parse(a.pairedAt));
}

/** Removes one paired phone, so its token no longer pairs. Null when no phone has that id. */
export async function removeDeviceRecord(id: string, file?: string): Promise<DeviceSummary | null> {
  const path = file ?? devicesFile();
  return serialized(path, async () => {
    const list = await readDevices(path);
    const at = list.findIndex((d) => deviceIdOf(d.token) === id);
    if (at < 0) return null;
    const [removed] = list.splice(at, 1);
    if (!removed) return null;
    await writeDevices(path, list);
    return summarize(removed);
  });
}

/**
 * Records that a paired phone was seen at `now`. A phone seen within SEEN_WRITE_EVERY_MS is not written again. Resolves
 * false when the token is not stored.
 */
export async function touchDevice(
  token: string,
  file?: string,
  now: number = Date.now(),
): Promise<boolean> {
  const path = file ?? devicesFile();
  return serialized(path, async () => {
    const list = await readDevices(path);
    const record = list.find((d) => d.token === token);
    if (!record) return false;
    if (now - activityMs(record) < SEEN_WRITE_EVERY_MS) return true;
    record.lastSeenAt = new Date(now).toISOString();
    await writeDevices(path, list);
    return true;
  });
}

/** Legacy plaintext check: every stored token is compared, in constant time, so the timing shows no match. */
export async function deviceTokenOk(token: string, file?: string): Promise<boolean> {
  if (!/^[a-f0-9]{32}$/.test(token)) return false;
  const list = await readDevices(file ?? devicesFile());
  const want = Buffer.from(token, "utf8");
  let found = false;
  for (const d of list) {
    const have = Buffer.from(d.token, "utf8");
    if (have.length === want.length && timingSafeEqual(have, want)) found = true;
  }
  return found;
}

/**
 * The stored device whose token made this proof for this challenge, or null. Every record is checked, so
 * the time taken does not show which one matched.
 */
export async function matchDeviceProof(
  proof: string,
  nonceHex: string,
  file?: string,
): Promise<DeviceRecord | null> {
  const list = await readDevices(file ?? devicesFile());
  let found: DeviceRecord | null = null;
  for (const d of list) {
    if (proofMatches(proof, d.token, nonceHex) && found === null) found = d;
  }
  return found;
}
