import { describe, expect, it } from "vitest";
import { hostErrorReply, withHostErrorReply } from "./host-error.js";

class FakeSocket {
  readonly OPEN = 1;
  readyState = 1;
  readonly sent: string[] = [];
  send(data: string): void {
    this.sent.push(data);
  }
}

describe("host error reply", () => {
  it("answers a message that throws with host_error, and the handler still resolves", async () => {
    const ws = new FakeSocket();
    const guarded = withHostErrorReply<FakeSocket>(async () => {
      throw new Error("pairing store unreadable");
    });
    await expect(guarded(ws, "{}")).resolves.toBeUndefined();
    expect(ws.sent.map((s) => JSON.parse(s))).toEqual([
      { type: "error", reason: "host_error", detail: "pairing store unreadable" },
    ]);
  });

  it("passes a normal reply through without adding an error", async () => {
    const ws = new FakeSocket();
    const guarded = withHostErrorReply<FakeSocket>(async (sock) => {
      sock.send(JSON.stringify({ type: "status" }));
    });
    await guarded(ws, "{}");
    expect(ws.sent).toEqual([JSON.stringify({ type: "status" })]);
  });

  it("gives the text of a value that was thrown and is not an Error", () => {
    expect(hostErrorReply("plain text")).toEqual({
      type: "error",
      reason: "host_error",
      detail: "plain text",
    });
  });

  it("writes nothing to a socket that is no longer open", async () => {
    const ws = new FakeSocket();
    ws.readyState = 3;
    const guarded = withHostErrorReply<FakeSocket>(async () => {
      throw new Error("the phone left");
    });
    await guarded(ws, "{}");
    expect(ws.sent).toEqual([]);
  });
});
