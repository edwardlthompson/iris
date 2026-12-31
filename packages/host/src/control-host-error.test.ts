import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createControlHandler } from "./control.js";
import type { PairingService } from "./pairing.js";

// The control handler starts Claude Code's permission watch and never stops it. The watch writes a heartbeat into
// IRIS_HOME every half second, which here is the live Iris folder. This stub keeps it off that folder.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  readonly sent: Array<Record<string, unknown>> = [];
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
}

describe("control handler answers a message that fails inside", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-control-error-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("replies host_error instead of rejecting, so the phone is not left waiting", async () => {
    const pairing = {
      pair: () => {
        throw new Error("pairing store unreadable");
      },
    } as unknown as PairingService;
    // The code matches, and approval is off, so the request reaches the pairing service that throws.
    const handle = createControlHandler({
      pairing,
      fingerprint: "000000",
      stateDir: root,
      requireApproval: false,
    });
    const ws = new FakeSocket();
    // A phone opens its socket before it sends a code, so the code reaches the pairing service.
    handle.open(ws as unknown as WebSocket, {
      headers: { host: "192.168.1.20:7842" },
      remote: "192.168.1.50",
    });

    await expect(
      handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", code: "000000" })),
    ).resolves.toBeUndefined();
    // The challenge comes first; the error is the reply under test.
    expect(ws.sent.filter((m) => (m as { type?: string }).type === "error")).toEqual([
      expect.objectContaining({
        type: "error",
        reason: "host_error",
        detail: "pairing store unreadable",
      }),
    ]);
  });
});
