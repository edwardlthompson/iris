import { afterEach, describe, expect, it, vi } from "vitest";

// A fake debug socket. Each test decides whether it answers, and whether it is still open.
interface FakeSession {
  evaluate: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  isOpen: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
}

const fake = vi.hoisted(() => ({ connect: vi.fn() }));

vi.mock("./cdp.js", () => ({
  connectCdp: (...args: unknown[]) => fake.connect(...args),
}));

import { cdpAgentBusy, cdpBusyWindows } from "./busy-cdp.js";

function session(answer: () => Promise<unknown>, open = true): FakeSession {
  return {
    evaluate: vi.fn(answer),
    close: vi.fn(),
    isOpen: vi.fn(() => open),
    send: vi.fn(),
  };
}

function stubPages(pages: unknown[]): void {
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => pages }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fake.connect.mockReset();
});

describe("busy probes", () => {
  it("keeps one socket per target and reuses it for later probes", async () => {
    stubPages([{ type: "page", url: "vscode-file://a", webSocketDebuggerUrl: "ws://reuse/1" }]);
    const live = session(async () => false);
    fake.connect.mockResolvedValue(live);
    await cdpAgentBusy(9000);
    await cdpAgentBusy(9000);
    expect(fake.connect).toHaveBeenCalledTimes(1);
    expect(live.close).not.toHaveBeenCalled();
  });

  it("gives up on a target that never answers, closes its socket, and leaves it alone for a minute", async () => {
    stubPages([{ type: "page", url: "vscode-file://b", webSocketDebuggerUrl: "ws://hung/1" }]);
    const hung = session(() => new Promise<never>(() => {}));
    fake.connect.mockResolvedValue(hung);
    vi.useFakeTimers();
    const first = cdpAgentBusy(9000);
    await vi.advanceTimersByTimeAsync(2500);
    await expect(first).resolves.toBe(false);
    expect(hung.close).toHaveBeenCalledTimes(1);

    await cdpAgentBusy(9000);
    expect(fake.connect).toHaveBeenCalledTimes(1);

    fake.connect.mockResolvedValue(session(async () => true));
    await vi.advanceTimersByTimeAsync(60_001);
    await expect(cdpAgentBusy(9000)).resolves.toBe(true);
    expect(fake.connect).toHaveBeenCalledTimes(2);
  });

  it("reconnects at once when a page has closed its socket", async () => {
    stubPages([{ type: "page", url: "vscode-file://c", webSocketDebuggerUrl: "ws://closed/1" }]);
    fake.connect
      .mockResolvedValueOnce(session(async () => true, false))
      .mockResolvedValueOnce(session(async () => true));
    await expect(cdpAgentBusy(9000)).resolves.toBe(false);
    await expect(cdpAgentBusy(9000)).resolves.toBe(true);
    expect(fake.connect).toHaveBeenCalledTimes(2);
  });

  it("reports a Cursor window that never answers as not busy", async () => {
    stubPages([
      {
        type: "page",
        title: "Agents",
        url: "vscode-file://workbench/index.html",
        webSocketDebuggerUrl: "ws://window/1",
      },
    ]);
    const hung = session(() => new Promise<never>(() => {}));
    fake.connect.mockResolvedValue(hung);
    vi.useFakeTimers();
    const pending = cdpBusyWindows(9222);
    await vi.advanceTimersByTimeAsync(2500);
    await expect(pending).resolves.toEqual([{ title: "Agents", busy: false, activity: null }]);
    expect(hung.close).toHaveBeenCalledTimes(1);
  });
});
