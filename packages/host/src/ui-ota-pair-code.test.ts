import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startUiOtaServer } from "./ui-ota.js";

/**
 * The phone page loads from the loopback UI server (127.0.0.1:8787) and auto-pairs by reading /pair-code.json from
 * its own origin. That route was missing, so the page showed only the pairing form after each host restart.
 */
const RECORD = {
  code: "654321",
  ws: "ws://127.0.0.1:7842",
  rungs: [{ rung: "lan", ws: "ws://127.0.0.1:7842" }],
  ts: 1798164000000,
};

let home = "";
let www = "";
let priorHome: string | undefined;

beforeEach(() => {
  priorHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-ota-pair-home-"));
  www = mkdtempSync(join(tmpdir(), "iris-ota-pair-www-"));
  writeFileSync(join(www, "index.html"), "<!doctype html><title>Iris</title>");
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  vi.unstubAllEnvs();
  if (priorHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = priorHome;
  rmSync(home, { recursive: true, force: true });
  rmSync(www, { recursive: true, force: true });
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

/** "vitest" runs the main-thread server the tests use; "worker" runs the server the host ships. */
async function startServer(
  mode: "vitest" | "worker",
): Promise<{ port: number; close: () => void }> {
  if (mode === "worker") vi.stubEnv("VITEST", "");
  const port = await freePort();
  const server = await startUiOtaServer(port, www);
  expect(server).not.toBeNull();
  return {
    port,
    close: () => {
      (server as { closeAllConnections?: () => void } | null)?.closeAllConnections?.();
      server?.close();
    },
  };
}

describe.each(["vitest", "worker"] as const)("UI server /pair-code.json (%s server)", (mode) => {
  it("serves the live pairing record from the Iris home", async () => {
    writeFileSync(join(home, "pair-code.json"), JSON.stringify(RECORD));
    const { port, close } = await startServer(mode);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/pair-code.json?t=1`);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual(RECORD);
    } finally {
      close();
    }
  });

  it("answers 404 until the host has published a code", async () => {
    const { port, close } = await startServer(mode);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/pair-code.json?t=1`);
      expect(res.status).toBe(404);
    } finally {
      close();
    }
  });

  it("still serves the page itself", async () => {
    const { port, close } = await startServer(mode);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("Iris");
    } finally {
      close();
    }
  });
});
