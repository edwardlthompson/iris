import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addressFileFor, openAddress } from "@iris/relay-core";
import { issueDeviceToken, pairedTokens } from "./devices.js";
import { createGistPublisher, type GhResult, type GhRunner } from "./tunnel-publish.js";

const URL = "wss://quiet-river-example.trycloudflare.com";
const NEXT_URL = "wss://calm-hill-42.trycloudflare.com";
const TOKEN_A = "0123456789abcdef0123456789abcdef";
const TOKEN_B = "fedcba9876543210fedcba9876543210";
const NOW = 1_790_000_000_000;

/**
 * A fake `gh api`: it keeps the gist's files in memory, applies a POST or a PATCH the way GitHub does (a null file is
 * removed), and records each call with the body it was sent. Tests can make the next call fail.
 */
function fakeGh() {
  const calls: Array<{ args: string[]; body: string }> = [];
  const files = new Map<string, string>();
  let next: GhResult | null = null;
  const run: GhRunner = async (args, body) => {
    calls.push({ args, body });
    if (next) {
      const failure = next;
      next = null;
      return failure;
    }
    const sent = JSON.parse(body) as { files: Record<string, { content: string } | null> };
    for (const [name, value] of Object.entries(sent.files)) {
      if (value === null) files.delete(name);
      else files.set(name, value.content);
    }
    return { ok: true, stdout: JSON.stringify({ id: "gist123" }), stderr: "" };
  };
  return {
    run,
    calls,
    files,
    failNext: (result: GhResult) => {
      next = result;
    },
  };
}

describe("the paired tokens the publisher seals for (Sprint 26, row 21)", () => {
  it("lists every paired phone's token, and none while no phone has paired", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-tokens-"));
    try {
      const file = join(dir, "devices.json");
      expect(await pairedTokens(file)).toEqual([]);
      const first = await issueDeviceToken(file);
      const second = await issueDeviceToken(file);
      expect(await pairedTokens(file)).toEqual([first, second]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("tunnel publisher: the sealed address in a secret gist (Sprint 26, row 21)", () => {
  let dir: string;
  let stateFile: string;
  let tokens: string[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-gist-"));
    stateFile = join(dir, "tunnel-gist.json");
    tokens = [TOKEN_A];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function make(gh = fakeGh()) {
    const publisher = createGistPublisher({
      stateFile,
      deviceTokens: async () => [...tokens],
      run: gh.run,
      now: () => NOW,
    });
    return { publisher, gh };
  }

  it("creates one secret gist with a sealed file for each paired device, and keeps its id", async () => {
    const { publisher, gh } = make();
    expect(await publisher.publish(URL)).toEqual(
      expect.objectContaining({ ok: true, id: "gist123", ts: NOW }),
    );
    expect(gh.calls[0]!.args).toEqual(["api", "--method", "POST", "/gists", "--input", "-"]);
    const body = JSON.parse(gh.calls[0]!.body) as {
      public: boolean;
      files: Record<string, { content: string }>;
    };
    expect(body.public).toBe(false);
    expect(Object.keys(body.files)).toEqual([addressFileFor(TOKEN_A)]);
    expect(openAddress(TOKEN_A, body.files[addressFileFor(TOKEN_A)]!.content)).toEqual({
      url: URL,
      ts: NOW,
    });
    expect(publisher.gistId()).toBe("gist123");
    expect(JSON.parse(readFileSync(stateFile, "utf8"))).toEqual({
      id: "gist123",
      files: [addressFileFor(TOKEN_A)],
    });
  });

  it("sends gh no readable value: neither the token nor the plain address is in the request", async () => {
    const { publisher, gh } = make();
    await publisher.publish(URL);
    expect(gh.calls[0]!.body).not.toContain(TOKEN_A);
    expect(gh.calls[0]!.body).not.toContain(URL);
  });

  it("updates the same gist with a PATCH for the next address", async () => {
    const { publisher, gh } = make();
    await publisher.publish(URL);
    await publisher.publish(NEXT_URL);
    expect(gh.calls[1]!.args).toEqual([
      "api",
      "--method",
      "PATCH",
      "/gists/gist123",
      "--input",
      "-",
    ]);
    expect(openAddress(TOKEN_A, gh.files.get(addressFileFor(TOKEN_A))!)).toEqual({
      url: NEXT_URL,
      ts: NOW,
    });
  });

  it("withdraws the address by sealing a null URL into each device's file", async () => {
    const { publisher, gh } = make();
    await publisher.publish(URL);
    await publisher.publish(null);
    expect(openAddress(TOKEN_A, gh.files.get(addressFileFor(TOKEN_A))!)).toEqual({
      url: null,
      ts: NOW,
    });
  });

  it("gives each paired device its own file, and removes the file of a device that has unpaired", async () => {
    tokens = [TOKEN_A, TOKEN_B];
    const { publisher, gh } = make();
    await publisher.publish(URL);
    expect([...gh.files.keys()].sort()).toEqual(
      [addressFileFor(TOKEN_A), addressFileFor(TOKEN_B)].sort(),
    );
    tokens = [TOKEN_B];
    await publisher.publish(URL);
    expect([...gh.files.keys()]).toEqual([addressFileFor(TOKEN_B)]);
  });

  it("does nothing, and calls gh not at all, while no device has paired", async () => {
    tokens = [];
    const { publisher, gh } = make();
    expect(await publisher.publish(URL)).toEqual({ ok: false, reason: "no_devices" });
    expect(gh.calls).toHaveLength(0);
    expect(publisher.gistId()).toBeNull();
  });

  it("reports gh as unavailable when it is not installed, without throwing", async () => {
    const gh = fakeGh();
    gh.failNext({ ok: false, stdout: "", stderr: "spawn gh ENOENT", missing: true });
    const { publisher } = make(gh);
    expect(await publisher.publish(URL)).toEqual({ ok: false, reason: "gh_unavailable" });
    expect(publisher.gistId()).toBeNull();
  });

  it("reports a failed gh call with a short detail, and keeps no gist id", async () => {
    const gh = fakeGh();
    gh.failNext({ ok: false, stdout: "", stderr: `HTTP 401: Bad credentials ${"x".repeat(600)}` });
    const { publisher } = make(gh);
    const result = await publisher.publish(URL);
    expect(result).toMatchObject({ ok: false, reason: "gh_failed" });
    expect(result.ok === false && result.detail?.length).toBeLessThanOrEqual(300);
    expect(publisher.gistId()).toBeNull();
  });

  it("publishes the last address again for a device that has just paired", async () => {
    const { publisher, gh } = make();
    await publisher.publish(URL);
    tokens = [TOKEN_A, TOKEN_B];
    expect(await publisher.refresh()).toMatchObject({ ok: true });
    expect(openAddress(TOKEN_B, gh.files.get(addressFileFor(TOKEN_B))!)).toEqual({
      url: URL,
      ts: NOW,
    });
  });

  it("does not publish on refresh when no address has ever been published", async () => {
    const { publisher, gh } = make();
    expect(await publisher.refresh()).toBeNull();
    expect(gh.calls).toHaveLength(0);
  });

  it("runs publications one after another, so the last address written is the one that stays", async () => {
    const { publisher, gh } = make();
    const first = publisher.publish(URL);
    const second = publisher.publish(null);
    await Promise.all([first, second]);
    expect(gh.calls.map((c) => c.args[2])).toEqual(["POST", "PATCH"]);
    expect(openAddress(TOKEN_A, gh.files.get(addressFileFor(TOKEN_A))!)).toEqual({
      url: null,
      ts: NOW,
    });
  });

  it("keeps the gist id across a restart, so the next address is a PATCH to the same gist", async () => {
    await make().publisher.publish(URL);
    const again = make();
    await again.publisher.publish(NEXT_URL);
    expect(again.gh.calls[0]!.args).toEqual([
      "api",
      "--method",
      "PATCH",
      "/gists/gist123",
      "--input",
      "-",
    ]);
  });

  it("makes a new gist when the old one was deleted by hand", async () => {
    const { publisher, gh } = make();
    await publisher.publish(URL);
    gh.failNext({
      ok: false,
      stdout: "",
      stderr: "HTTP 404: Not Found (https://api.github.com/gists/gist123)",
    });
    expect(await publisher.publish(NEXT_URL)).toMatchObject({ ok: false, reason: "gh_failed" });
    expect(publisher.gistId()).toBeNull();
    expect(await publisher.publish(NEXT_URL)).toEqual(
      expect.objectContaining({ ok: true, id: "gist123", ts: NOW }),
    );
    expect(gh.calls.at(-1)!.args[2]).toBe("POST");
  });

  it("drain() resolves once every queued publication has finished", async () => {
    const { publisher } = make();
    void publisher.publish(URL);
    await publisher.drain();
    expect(publisher.gistId()).toBe("gist123");
  });
});
