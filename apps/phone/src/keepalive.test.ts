import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKeepAlive, DEAD_AFTER_MS, KEEPALIVE_MS } from "../www/keepalive.js";

describe("keep-alive for the host socket (Dec 2026: idle tunnel sockets were dropped)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends a ping every interval", () => {
    const send = vi.fn();
    const keepAlive = createKeepAlive({ send, onDead: vi.fn() });
    keepAlive.start();
    vi.advanceTimersByTime(KEEPALIVE_MS * 2);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith({ type: "ping" });
    keepAlive.stop();
  });

  it("reports the link dead after the host goes silent, once it has answered a ping", () => {
    const onDead = vi.fn();
    const keepAlive = createKeepAlive({ send: vi.fn(), onDead });
    keepAlive.start();
    keepAlive.pong();
    vi.advanceTimersByTime(DEAD_AFTER_MS + KEEPALIVE_MS);
    expect(onDead).toHaveBeenCalledTimes(1);
    expect(keepAlive.running()).toBe(false);
  });

  it("never reports dead before the host has answered once, so an older host is not dropped", () => {
    const onDead = vi.fn();
    const keepAlive = createKeepAlive({ send: vi.fn(), onDead });
    keepAlive.start();
    vi.advanceTimersByTime(10 * 60_000);
    expect(onDead).not.toHaveBeenCalled();
    keepAlive.stop();
  });

  it("keeps the link while any frame from the host keeps arriving", () => {
    const onDead = vi.fn();
    const keepAlive = createKeepAlive({ send: vi.fn(), onDead });
    keepAlive.start();
    keepAlive.pong();
    for (let i = 0; i < 10; i += 1) {
      vi.advanceTimersByTime(KEEPALIVE_MS);
      keepAlive.heard();
    }
    expect(onDead).not.toHaveBeenCalled();
    keepAlive.stop();
  });

  it("stop ends the pings and the dead check", () => {
    const send = vi.fn();
    const onDead = vi.fn();
    const keepAlive = createKeepAlive({ send, onDead });
    keepAlive.start();
    keepAlive.pong();
    keepAlive.stop();
    vi.advanceTimersByTime(10 * 60_000);
    expect(send).not.toHaveBeenCalled();
    expect(onDead).not.toHaveBeenCalled();
    expect(keepAlive.running()).toBe(false);
  });
});
