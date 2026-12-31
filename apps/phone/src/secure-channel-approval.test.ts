import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pairFailureMessage, pairOver, pairReply } from "../www/secure-channel.js";

/** A socket that takes listeners and lets a test send it frames, as the browser's WebSocket would. */
class FakeSocket {
  private listeners = new Map<string, Array<(ev: unknown) => void>>();
  sent: string[] = [];
  closed = false;
  addEventListener(type: string, fn: (ev: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: (ev: unknown) => void): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((f) => f !== fn),
    );
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
  frame(obj: unknown): void {
    for (const fn of this.listeners.get("message") ?? []) fn({ data: JSON.stringify(obj) });
  }
}

const NONCE = "ab".repeat(16);
const TOKEN = "cd".repeat(16);

describe("phone waits for the PC to decide a new pairing", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps waiting once the host says the request is pending, then takes the token", async () => {
    const socket = new FakeSocket();
    const onPending = vi.fn();
    const pairing = pairOver(
      socket as unknown as WebSocket,
      { code: "123456", label: "Android 17 · CPH2655" },
      8000,
      { onPending },
    );
    socket.frame({ type: "challenge", nonce: NONCE });
    expect(JSON.parse(socket.sent[0] ?? "null")).toEqual({
      type: "pair",
      code: "123456",
      label: "Android 17 · CPH2655",
    });
    socket.frame({ type: "pair_pending", waitMs: 120000 });
    expect(onPending).toHaveBeenCalledTimes(1);
    socket.frame({ type: "paired", token: TOKEN, rungs: [] });
    const result = await pairing;
    expect(result.msg).toMatchObject({ type: "paired", token: TOKEN });
    expect(result.failed).toBeUndefined();
  });

  it("ends with the host's reason when the PC declines the request", async () => {
    const socket = new FakeSocket();
    const pairing = pairOver(socket as unknown as WebSocket, { code: "123456" }, 8000, {
      onPending: () => undefined,
    });
    socket.frame({ type: "challenge", nonce: NONCE });
    socket.frame({ type: "pair_pending", waitMs: 120000 });
    socket.frame({ type: "error", reason: "pair_denied" });
    expect(await pairing).toEqual({ failed: "pair_denied" });
    expect(socket.closed).toBe(true);
  });

  it("waits out the PC's approval window, not the normal pairing timeout", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    let settled: unknown = null;
    const pairing = pairOver(socket as unknown as WebSocket, { code: "123456" }, 8000, {
      onPending: () => undefined,
    }).then((result) => {
      settled = result;
    });
    socket.frame({ type: "challenge", nonce: NONCE });
    socket.frame({ type: "pair_pending", waitMs: 120000 });
    await vi.advanceTimersByTimeAsync(8000 + 60000);
    expect(settled).toBeNull();
    await vi.advanceTimersByTimeAsync(120000 + 10000);
    await pairing;
    expect(settled).toEqual({ failed: "timeout" });
  });
});

describe("pairing failure words", () => {
  it("says what to do for a declined, timed-out, used, expired or replaced code", () => {
    expect(pairFailureMessage("pair_denied")).toMatch(/declined/);
    expect(pairFailureMessage("pair_timeout")).toMatch(/in time/);
    expect(pairFailureMessage("code_used")).toMatch(/already used/);
    expect(pairFailureMessage("code_expired")).toMatch(/expired/);
    expect(pairFailureMessage("code_replaced")).toMatch(/newer code/);
  });

  it("sends the device label with a code, and no label when none is given", () => {
    expect(
      pairReply({ type: "challenge", nonce: NONCE }, { code: "123456", label: "Phone" }),
    ).toEqual({
      type: "pair",
      code: "123456",
      label: "Phone",
    });
    expect(pairReply({ type: "challenge", nonce: NONCE }, { code: "123456" })).toEqual({
      type: "pair",
      code: "123456",
    });
  });
});
