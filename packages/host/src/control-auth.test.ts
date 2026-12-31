import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  admitPendingSocket,
  clientAddress,
  createFailureLimiter,
  createPendingGate,
  legacyPlainPairAllowed,
  viaTunnel,
} from "./control-auth.js";

// The control handler starts Claude Code's permission watch and never stops it. The watch writes a heartbeat into
// IRIS_HOME every half second, which here is the live Iris folder. This stub keeps it off that folder.
vi.mock("./permission-bridge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./permission-bridge.js")>()),
  startPermissionWatch: () => ({ stop: () => {} }),
}));

describe("control gate: the address a failure is counted against", () => {
  it("is the phone's own address on the LAN, whatever headers it sends", () => {
    expect(
      clientAddress({ remote: "192.168.1.50", headers: { "cf-connecting-ip": "203.0.113.9" } }),
    ).toBe("192.168.1.50");
  });

  it("is the phone the tunnel names when the request comes from loopback", () => {
    expect(
      clientAddress({
        remote: "127.0.0.1",
        headers: { "cf-ray": "8a1b2c3d4e5f-SJC", "cf-connecting-ip": "203.0.113.9" },
      }),
    ).toBe("203.0.113.9");
  });

  it("is loopback itself when no tunnel header names a phone, as over the USB reverse", () => {
    expect(clientAddress({ remote: "127.0.0.1", headers: {} })).toBe("127.0.0.1");
    expect(clientAddress({ remote: "::1", headers: { "cf-connecting-ip": "  " } })).toBe("::1");
  });

  it("is empty when the socket has no address", () => {
    expect(clientAddress({ remote: undefined, headers: {} })).toBe("");
  });
});

describe("control gate: legacy plaintext pairing flag", () => {
  it("is off unless IRIS_LEGACY_PLAINTEXT_PAIR is exactly 1", () => {
    expect(legacyPlainPairAllowed({})).toBe(false);
    expect(legacyPlainPairAllowed({ IRIS_LEGACY_PLAINTEXT_PAIR: "" })).toBe(false);
    expect(legacyPlainPairAllowed({ IRIS_LEGACY_PLAINTEXT_PAIR: "true" })).toBe(false);
    expect(legacyPlainPairAllowed({ IRIS_LEGACY_PLAINTEXT_PAIR: "0" })).toBe(false);
    expect(legacyPlainPairAllowed({ IRIS_LEGACY_PLAINTEXT_PAIR: "1" })).toBe(true);
  });
});

describe("control gate: tunnel detection", () => {
  it("treats a request as coming through a tunnel when Cloudflare headers are present", () => {
    expect(viaTunnel({ "cf-ray": "8a1b2c3d4e5f-SJC" })).toBe(true);
    expect(viaTunnel({ "cf-connecting-ip": "203.0.113.9" })).toBe(true);
    expect(viaTunnel({ host: "192.168.1.20:7842" })).toBe(false);
    expect(viaTunnel({})).toBe(false);
  });
});

describe("control gate: failed proofs", () => {
  it("blocks an address after five failures in a minute, and lets it back after the block", () => {
    let now = 0;
    const limiter = createFailureLimiter({
      max: 5,
      windowMs: 60_000,
      blockMs: 60_000,
      now: () => now,
    });
    for (let i = 0; i < 5; i++) {
      expect(limiter.blocked("10.0.0.9")).toBe(false);
      limiter.fail("10.0.0.9");
    }
    expect(limiter.blocked("10.0.0.9")).toBe(true);
    expect(limiter.blocked("10.0.0.10")).toBe(false);
    now = 60_001;
    expect(limiter.blocked("10.0.0.9")).toBe(false);
  });
});

describe("control gate: unauthenticated sockets", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("admits five pending sockets, refuses a sixth, and closes idle ones after ten seconds", () => {
    vi.useFakeTimers();
    const closed: number[] = [];
    const gate = createPendingGate({ max: 5, idleMs: 10_000 });
    const socks = Array.from({ length: 6 }, (_, id) => ({ id }));
    for (let i = 0; i < 5; i++) {
      expect(gate.admit(socks[i]!, () => closed.push(i))).toBe(true);
    }
    expect(gate.admit(socks[5]!, () => closed.push(5))).toBe(false);
    vi.advanceTimersByTime(9_999);
    expect(closed).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(closed.sort()).toEqual([0, 1, 2, 3, 4]);
    expect(gate.size()).toBe(0);
  });

  it("stops the idle timer for a socket that paired in time", () => {
    vi.useFakeTimers();
    const closed: number[] = [];
    const gate = createPendingGate({ max: 5, idleMs: 10_000 });
    const sock = { id: 1 };
    gate.admit(sock, () => closed.push(1));
    gate.release(sock);
    vi.advanceTimersByTime(20_000);
    expect(closed).toEqual([]);
    expect(gate.size()).toBe(0);
  });

  it("a message from an unpaired socket starts its idle window again", () => {
    vi.useFakeTimers();
    const closed: number[] = [];
    const gate = createPendingGate({ max: 5, idleMs: 10_000, capMs: 60_000 });
    const sock = { id: 1 };
    gate.admit(sock, () => closed.push(1));
    vi.advanceTimersByTime(9_000);
    gate.touch(sock);
    vi.advanceTimersByTime(9_000);
    expect(closed).toEqual([]);
    vi.advanceTimersByTime(1_000);
    expect(closed).toEqual([1]);
    expect(gate.size()).toBe(0);
  });

  it("the total cap closes a socket that keeps sending, however often it talks", () => {
    vi.useFakeTimers();
    const closed: number[] = [];
    const gate = createPendingGate({ max: 5, idleMs: 10_000, capMs: 25_000 });
    const sock = { id: 1 };
    gate.admit(sock, () => closed.push(1));
    for (const step of [9_000, 9_000, 6_000]) {
      vi.advanceTimersByTime(step);
      gate.touch(sock);
    }
    // Now 24 s in. The cap is 25 s, so the socket closes then, not 10 s after its last message.
    vi.advanceTimersByTime(999);
    expect(closed).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(closed).toEqual([1]);
    expect(gate.size()).toBe(0);
  });

  it("a touch after the socket has paired or closed does nothing", () => {
    vi.useFakeTimers();
    const closed: number[] = [];
    const gate = createPendingGate({ max: 5, idleMs: 10_000 });
    const sock = { id: 1 };
    gate.admit(sock, () => closed.push(1));
    gate.release(sock);
    gate.touch(sock);
    vi.advanceTimersByTime(60_000);
    expect(closed).toEqual([]);
    expect(gate.size()).toBe(0);
  });
});

describe("control gate: a socket that closes before it pairs", () => {
  it("gives its slot back at once, so a phone that retries cannot lock the others out", () => {
    const gate = createPendingGate({ max: 5, idleMs: 10_000 });
    const socks = Array.from({ length: 6 }, () => new EventEmitter());
    for (let i = 0; i < 5; i++) {
      expect(admitPendingSocket(gate, socks[i]!, () => {})).toBe(true);
    }
    socks[0]!.emit("close");
    expect(admitPendingSocket(gate, socks[5]!, () => {})).toBe(true);
    expect(gate.size()).toBe(5);
  });

  it("still refuses while five sockets are open, and reports each refusal", () => {
    const gate = createPendingGate({ max: 5, idleMs: 10_000 });
    const socks = Array.from({ length: 6 }, () => new EventEmitter());
    const refusals: number[] = [];
    for (let i = 0; i < 5; i++) {
      admitPendingSocket(
        gate,
        socks[i]!,
        () => {},
        () => refusals.push(i),
      );
    }
    expect(
      admitPendingSocket(
        gate,
        socks[5]!,
        () => {},
        () => refusals.push(5),
      ),
    ).toBe(false);
    expect(refusals).toEqual([5]);
    expect(gate.size()).toBe(5);
  });
});
