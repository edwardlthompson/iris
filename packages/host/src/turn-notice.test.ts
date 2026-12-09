import { beforeEach, describe, expect, it, vi } from "vitest";

const writeFileSync = vi.fn();
const mkdirSync = vi.fn();
const dispatchChannelAlert = vi.fn(async () => {});

vi.mock("node:fs", () => ({
  writeFileSync: (...a: unknown[]) => writeFileSync(...a),
  mkdirSync: (...a: unknown[]) => mkdirSync(...a),
}));
vi.mock("node:os", () => ({ homedir: () => "/home/test" }));
vi.mock("./channel-bridge.js", () => ({
  dispatchChannelAlert: (...a: unknown[]) => dispatchChannelAlert(...(a as [])),
}));

const { publishTurnNotice } = await import("./turn-notice.js");

describe("publishTurnNotice", () => {
  beforeEach(() => {
    writeFileSync.mockClear();
    mkdirSync.mockClear();
    dispatchChannelAlert.mockClear();
  });

  it("writes the Windows balloon file by default", () => {
    publishTurnNotice("Iris · Claude Code", "Reply ready");
    expect(writeFileSync).toHaveBeenCalledTimes(1);
    const [path, json] = writeFileSync.mock.calls[0] as [string, string];
    expect(path.endsWith("notify.json")).toBe(true);
    expect(JSON.parse(json)).toMatchObject({ title: "Iris · Claude Code", body: "Reply ready" });
  });

  it("skips the Windows balloon when desktop is false, but still sends channel alerts", () => {
    publishTurnNotice("Iris · Heartbeat", "all good", { desktop: false });
    expect(writeFileSync).not.toHaveBeenCalled();
    expect(mkdirSync).not.toHaveBeenCalled();
    expect(dispatchChannelAlert).toHaveBeenCalledWith("Iris · Heartbeat", "all good");
  });
});
