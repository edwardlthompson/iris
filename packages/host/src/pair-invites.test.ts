import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildInviteUrl,
  consumePairInvite,
  createPairInvite,
  listActiveInvites,
  revokePairInvite,
} from "./pair-invites.js";

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-pair-invites-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("pair-invites (CB-01)", () => {
  it("creates single-use scoped guest invites and rejects reuse", () => {
    const inv = createPairInvite(
      { role: "bot_guest", allowedBotIds: ["chefbot1"], label: "Girlfriend", ttlMs: 60_000 },
      1000,
    );
    expect(inv.token.length).toBeGreaterThanOrEqual(20);
    expect(buildInviteUrl("wss://demo.trycloudflare.com", inv.token)).toContain(
      "iris://pair?host=wss%3A%2F%2Fdemo.trycloudflare.com&invite=",
    );
    expect(listActiveInvites(2000)).toHaveLength(1);
    const used = consumePairInvite(inv.token, 2000);
    expect(used?.role).toBe("bot_guest");
    expect(used?.allowedBotIds).toEqual(["chefbot1"]);
    expect(consumePairInvite(inv.token, 2000)).toBeNull();
    expect(listActiveInvites(2000)).toHaveLength(0);
  });

  it("expires old invites and supports manual revocation", () => {
    const inv = createPairInvite({ role: "bot_guest", ttlMs: 60_000 }, 1000);
    expect(consumePairInvite(inv.token, 62_000)).toBeNull();
    const inv2 = createPairInvite({ role: "viewer", ttlMs: 60_000 }, 1000);
    expect(revokePairInvite(inv2.id, 2000)).toBe(true);
    expect(consumePairInvite(inv2.token, 2000)).toBeNull();
  });
});
