import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { issueDeviceToken, pairedTokens, pairedTokensByRecency, touchDevice } from "./devices.js";

const HOUR = 60 * 60_000;

type Record = { token: string; pairedAt: string; lastSeenAt?: string };

async function withFile(run: (file: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "iris-devstore-"));
  try {
    await run(join(dir, "devices.json"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function readRecords(file: string): Promise<Record[]> {
  return JSON.parse(await readFile(file, "utf8")) as Record[];
}

describe("the device store keeps every pairing (Dec 2026: overlapping pairings dropped tokens)", () => {
  it("keeps every token when phones pair at the same moment", async () => {
    await withFile(async (file) => {
      const issued = await Promise.all(Array.from({ length: 25 }, () => issueDeviceToken(file)));
      const stored = await pairedTokens(file);
      expect(stored).toHaveLength(25);
      expect(new Set(stored).size).toBe(25);
      for (const token of issued) expect(stored).toContain(token);
    });
  });

  it("reads the last good copy when the list file is damaged, so one bad file cannot unpair every phone", async () => {
    await withFile(async (file) => {
      const first = await issueDeviceToken(file);
      await issueDeviceToken(file);
      await writeFile(file, "{not a list");
      expect(await pairedTokens(file)).toEqual([first]);
    });
  });

  it("leaves no temporary file behind after a write", async () => {
    await withFile(async (file) => {
      await issueDeviceToken(file);
      const names = await readdir(dirname(file));
      expect(names.filter((name) => name.endsWith(".tmp"))).toEqual([]);
    });
  });
});

describe("last seen and recency (Dec 2026: the gist keeps the phones seen last)", () => {
  it("records when a phone was last seen, and writes that at most once every ten minutes", async () => {
    await withFile(async (file) => {
      const token = await issueDeviceToken(file);
      const issuedAt = Date.parse((await readRecords(file))[0]!.pairedAt);
      // A new phone counts as seen when it pairs, so a touch inside the window leaves that time as it is.
      await touchDevice(token, file, issuedAt + 60_000);
      expect((await readRecords(file))[0]!.lastSeenAt).toBe(new Date(issuedAt).toISOString());
      await touchDevice(token, file, issuedAt + 11 * 60_000);
      expect((await readRecords(file))[0]!.lastSeenAt).toBe(
        new Date(issuedAt + 11 * 60_000).toISOString(),
      );
    });
  });

  it("lists the phone seen most recently first", async () => {
    await withFile(async (file) => {
      const first = await issueDeviceToken(file);
      await new Promise((resolve) => setTimeout(resolve, 5));
      const second = await issueDeviceToken(file);
      expect(await pairedTokensByRecency(file)).toEqual([second, first]);
      const later = Date.parse((await readRecords(file))[1]!.pairedAt) + HOUR;
      await touchDevice(first, file, later);
      expect(await pairedTokensByRecency(file)).toEqual([first, second]);
    });
  });
});
