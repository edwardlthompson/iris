import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { proofMatches } from "@iris/relay-core";
import { irisHome } from "./iris-home.js";
import { jsonArray, readStateFile } from "./state-file.js";

export type DeviceRecord = { token: string; pairedAt: string };

function devicesFile(file = join(irisHome(), "devices.json")): string {
  return file;
}

/** Rule R-02: an unreadable list is kept aside, never treated as empty and written over. */
async function readDevices(file: string): Promise<DeviceRecord[]> {
  return readStateFile<DeviceRecord[]>(file, [], jsonArray);
}

/** The token of every paired phone, for the publisher that seals each phone's tunnel address. */
export async function pairedTokens(file?: string): Promise<string[]> {
  return (await readDevices(file ?? devicesFile())).map((d) => d.token);
}

/** Remember a phone so it can reconnect without the 6-digit code. */
export async function issueDeviceToken(file?: string): Promise<string> {
  const path = file ?? devicesFile();
  const token = randomBytes(16).toString("hex");
  const list = await readDevices(path);
  list.push({ token, pairedAt: new Date().toISOString() });
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(list), "utf8");
  return token;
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
