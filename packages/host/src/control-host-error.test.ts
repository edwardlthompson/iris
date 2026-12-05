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
    const handle = createControlHandler({ pairing, fingerprint: "000000", stateDir: root });
    const ws = new FakeSocket();

    await expect(
      handle(ws as unknown as WebSocket, JSON.stringify({ type: "pair", code: "123456" })),
    ).resolves.toBeUndefined();
    expect(ws.sent).toEqual([
      expect.objectContaining({
        type: "error",
        reason: "host_error",
        detail: "pairing store unreadable",
      }),
    ]);
  });
});
