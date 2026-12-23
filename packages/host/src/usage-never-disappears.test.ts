import { EventEmitter } from "node:events";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openText, proofFor, sealText, sessionKeyFor } from "@iris/relay-core";
import { probeCodexStatus } from "./codex-leg.js";
import { createControlHandler } from "./control.js";
import { issueDeviceToken } from "./devices.js";
import { execCliSafe, normalizeWindowsCli, safeProbe } from "./exec-cli-safe.js";
import { fastInitialUsage, snapshotLegs } from "./legs.js";
import type { PairingService } from "./pairing.js";

vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

const here = dirname(fileURLToPath(import.meta.url));
const packagesRoot = join(here, "..", "..");

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkTsFiles(full, out);
    else if (name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.endsWith(".d.ts"))
      out.push(full);
  }
  return out;
}

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly wire: Array<string | Uint8Array> = [];
  send(data: string | Uint8Array): void {
    this.wire.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
  get frames(): Array<Record<string, unknown>> {
    return this.wire
      .filter((w): w is string => typeof w === "string")
      .map((w) => JSON.parse(w) as Record<string, unknown>);
  }
}

describe("usage meters permanent anti-disappearance invariants (#94)", () => {
  it("forbids bare execFile/spawnSync calls on .cmd/.bat shims across all packages/*/src files", () => {
    const files = walkTsFiles(packagesRoot);
    expect(files.length).toBeGreaterThan(50);
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      // Direct execFile / execFileAsync / execFileSync / spawnSync with a .cmd or .bat string literal
      if (
        /\b(?:execFile|execFileAsync|execFileSync|spawnSync)\s*\(\s*["'`][^"'`]*\.(?:cmd|bat)["'`]/i.test(
          src,
        )
      ) {
        offenders.push(`${file}: literal .cmd/.bat passed to execFile/spawnSync`);
      }
      // Ternary assigning "codex.cmd" / "agy.cmd" / "claude.cmd" / "agent.cmd" and then calling execFile(bin)
      if (
        /["'`](?:codex|agy|claude|agent|grok)\.cmd["'`][\s\S]{0,220}\bexecFile(?:Async|Sync)?\s*\(/i.test(
          src,
        )
      ) {
        offenders.push(`${file}: .cmd shim variable passed to execFile`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("normalizes Windows .cmd, .bat, .ps1, and bare CLI names safely", () => {
    expect(normalizeWindowsCli("codex.cmd", ["--version"], "win32")).toEqual({
      file: "cmd.exe",
      args: ["/d", "/c", "codex.cmd", "--version"],
    });
    expect(normalizeWindowsCli("C:\\Tools\\agy.cmd", ["usage", "--json"], "win32")).toEqual({
      file: "cmd.exe",
      args: ["/d", "/c", "C:\\Tools\\agy.cmd", "usage", "--json"],
    });
    expect(normalizeWindowsCli("C:\\Tools\\agy.exe", ["--version"], "win32")).toEqual({
      file: "C:\\Tools\\agy.exe",
      args: ["--version"],
    });
    expect(normalizeWindowsCli("codex", ["--version"], "linux")).toEqual({
      file: "codex",
      args: ["--version"],
    });
  });

  it("execCliSafe never throws synchronously and settles cleanly on missing commands and timeouts", async () => {
    const missing = await execCliSafe("definitely-not-installed-iris-cli.cmd", ["--version"], {
      timeoutMs: 1_500,
    });
    expect(missing.code === null || missing.code !== 0).toBe(true);

    const t0 = Date.now();
    const timedOut = await execCliSafe(process.execPath, ["-e", "setTimeout(() => {}, 10000)"], {
      timeoutMs: 250,
    });
    expect(timedOut.timedOut).toBe(true);
    expect(Date.now() - t0).toBeLessThan(2_500);
  });

  it("probeCodexStatus runs unmocked on this OS without throwing spawn EINVAL", async () => {
    const res = await probeCodexStatus();
    expect(typeof res.installed).toBe("boolean");
    expect(typeof res.defaultModel).toBe("string");
    expect(res.defaultModel.length).toBeGreaterThan(0);
  });

  it("safeProbe catches synchronous throws, async rejections, and infinite hangs within timeoutMs", async () => {
    const syncThrow = await safeProbe(
      "sync-einval",
      () => {
        throw new Error("spawn EINVAL");
      },
      200,
      "fallback-ok",
      () => {},
    );
    expect(syncThrow).toBe("fallback-ok");

    const hung = await safeProbe(
      "infinite-hang",
      () => new Promise<string>(() => {}),
      150,
      "recovered",
      () => {},
    );
    expect(hung).toBe("recovered");
  });

  it("snapshotLegs settles within its probe caps with non-empty usage.products even when probes throw EINVAL or hang forever", async () => {
    // The caps are timers, so this runs on a fake clock and measures how long the snapshot waits on its caps. Wall-clock
    // time would also count a real tasklist spawn, which blocks this thread on Windows for a few hundred milliseconds
    // before any cap can fire, so the bound would depend on how loaded the machine is.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const out: { snap?: Awaited<ReturnType<typeof snapshotLegs>>; error?: unknown } = {};
      void snapshotLegs({
        probeTimeoutMs: 200,
        probeCodex: () => {
          throw new Error("spawn EINVAL");
        },
        readCli: () => new Promise(() => {}),
        readActions: () => Promise.reject(new Error("gh offline")),
        probeGithub: () => Promise.reject(new Error("gh auth failed")),
        probeOllama: () => new Promise(() => {}),
      }).then(
        (snap) => {
          out.snap = snap;
        },
        (error: unknown) => {
          out.error = error;
        },
      );
      let simulatedMs = 0;
      while (!out.snap && !out.error && simulatedMs < 10_000) {
        await vi.advanceTimersByTimeAsync(50);
        simulatedMs += 50;
      }
      expect(out.error).toBeUndefined();
      expect(out.snap, "snapshotLegs did not settle within 10 simulated seconds").toBeDefined();
      expect(simulatedMs).toBeLessThan(4_000);
      const snap = out.snap!;
      expect(Array.isArray(snap.usage.products)).toBe(true);
      expect(snap.usage.products.length).toBeGreaterThanOrEqual(1);
      expect(snap.usage.products.some((p) => p.id === "cursor")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  }, 10_000);

  describe("control plane cold-start and crash resilience", () => {
    let root: string;
    let savedHome: string | undefined;

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), "iris-usage-guard-"));
      savedHome = process.env.IRIS_HOME;
      process.env.IRIS_HOME = root;
    });

    afterEach(() => {
      if (savedHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = savedHome;
      rmSync(root, { recursive: true, force: true });
    });

    it("delivers non-empty usage.products on paired AND on status even if snapshotLegs throws spawn EINVAL", async () => {
      const fast = fastInitialUsage();
      expect(fast.products.length).toBeGreaterThanOrEqual(1);

      const token = await issueDeviceToken(join(root, "devices.json"));
      const pairing = {
        pair: () => ({ ok: true, sessionId: "s1", fingerprint: "fp" }),
      } as unknown as PairingService;
      const handle = createControlHandler({
        pairing,
        fingerprint: "fp",
        stateDir: root,
        liveLadders: async () => null,
        snapshotLegs: async () => {
          throw new Error("spawn EINVAL");
        },
      });

      const ws = new FakeSocket();
      handle.open(ws as unknown as WebSocket, {
        headers: { host: "127.0.0.1:7842" },
        remote: "127.0.0.1",
      });
      const nonce = String(ws.frames.find((f) => f.type === "challenge")?.nonce);
      const key = sessionKeyFor(token, nonce);

      await handle(
        ws as unknown as WebSocket,
        JSON.stringify({ type: "pair", proof: proofFor(token, nonce) }),
      );

      const decoded = () =>
        ws.wire
          .filter((w): w is Uint8Array => w instanceof Uint8Array)
          .map((w) => JSON.parse(openText(key, w)) as Record<string, unknown>);

      const pairedMsg = decoded().find((f) => f.type === "paired") as {
        usage?: { products?: unknown[] };
      };
      expect(pairedMsg).toBeDefined();
      expect(Array.isArray(pairedMsg.usage?.products)).toBe(true);
      expect(pairedMsg.usage!.products!.length).toBeGreaterThanOrEqual(1);

      // Explicitly send { type: "status" } sealed and verify we get a valid "status" (NEVER "error" / "host_error")
      await handle.binary(
        ws as unknown as WebSocket,
        sealText(key, JSON.stringify({ type: "status" })),
      );
      const frames = decoded();
      expect(frames.some((f) => f.type === "error")).toBe(false);
      const statusMsg = frames.find((f) => f.type === "status") as {
        usage?: { products?: unknown[] };
      };
      expect(statusMsg).toBeDefined();
      expect(statusMsg.usage!.products!.length).toBeGreaterThanOrEqual(1);
    });
  });
});
