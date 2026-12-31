import { randomBytes } from "node:crypto";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { irisHome } from "./iris-home.js";
import { mediaKeyId, type MediaRecipient } from "./media-seal.js";
import { jsonArray, readStateFile } from "./state-file.js";

/** A device key the host seals pictures to. Public material only: the phone keeps its private key. */
export type MediaRecipientRecord = MediaRecipient & { addedAt: string; deviceId?: string };

export function mediaRecipientsFile(): string {
  return join(irisHome(), "media-recipients.json");
}

const queues = new Map<string, Promise<unknown>>();
/** Reads and writes of one list run one after another, so two pairings at once keep both keys. */
function serialized<T>(file: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(file) ?? Promise.resolve();
  const run = previous.then(task, task);
  queues.set(
    file,
    run.catch(() => undefined),
  );
  return run;
}

function readRecords(file: string): MediaRecipientRecord[] {
  return (
    readStateFile<MediaRecipientRecord[] | null>(file, null, (text) =>
      jsonArray<MediaRecipientRecord>(text),
    ) ?? []
  );
}

async function writeRecords(file: string, list: MediaRecipientRecord[]): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temp, JSON.stringify(list, null, 2), "utf8");
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(temp, file);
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

/** Every device key pictures are sealed to. Empty when no phone has paired yet. */
export async function listMediaRecipients(file = mediaRecipientsFile()): Promise<MediaRecipient[]> {
  return readRecords(file).map(({ kid, publicKey }) => ({ kid, publicKey }));
}

/**
 * Records a device's public key, given as standard base64 of its 32 raw bytes. A key already on the list is not added again.
 * Anything else is refused, so a bad key can never leave a picture sealed to nobody.
 */
export async function addMediaRecipient(
  publicKeyB64: string,
  file = mediaRecipientsFile(),
  deviceId?: string,
): Promise<{ kid: string; added: boolean }> {
  const text = String(publicKeyB64 ?? "");
  const pub = Buffer.from(text, "base64");
  if (pub.length !== 32 || pub.toString("base64") !== text) {
    throw new Error("A device key must be a 32-byte X25519 public key in base64.");
  }
  const kid = mediaKeyId(pub);
  return serialized(file, async () => {
    const list = readRecords(file);
    const existing = list.find((r) => r.kid === kid);
    if (existing) {
      // A key sent again by a re-paired phone is linked to the new device, so removing that device removes the key.
      if (deviceId && existing.deviceId !== deviceId) {
        existing.deviceId = deviceId;
        await writeRecords(file, list);
      }
      return { kid, added: false };
    }
    list.push({
      kid,
      publicKey: text,
      addedAt: new Date().toISOString(),
      ...(deviceId ? { deviceId } : {}),
    });
    await writeRecords(file, list);
    return { kid, added: true };
  });
}

/** Removes every picture key that a removed device sent. Pictures sealed from now on are not sealed to it. */
export async function removeMediaRecipientsFor(
  deviceId: string,
  file = mediaRecipientsFile(),
): Promise<number> {
  return serialized(file, async () => {
    const list = readRecords(file);
    const kept = list.filter((r) => r.deviceId !== deviceId);
    const removed = list.length - kept.length;
    if (removed > 0) await writeRecords(file, kept);
    return removed;
  });
}

/** The device each stored picture key belongs to, for the PC's Devices list. */
export function mediaKeyDeviceIds(file = mediaRecipientsFile()): string[] {
  return readRecords(file).flatMap((r) => (r.deviceId ? [r.deviceId] : []));
}
