import type { ReleaseEvent } from "@iris/protocol";
import { describe, expect, it } from "vitest";
import { createReleaseDelivery } from "./release-delivery.js";

function release(tag: string): ReleaseEvent {
  return {
    v: 1,
    type: "release",
    repo: "acme/widget",
    tag,
    name: tag,
    url: `https://github.com/acme/widget/releases/tag/${tag}`,
    outcome: "finished",
    at: "2026-11-30T12:00:00.000Z",
  };
}

/** A phone socket: it takes what it is sent while open, and refuses once it has closed. */
function phone(open = true) {
  const got: ReleaseEvent[] = [];
  return {
    got,
    send: (event: ReleaseEvent): boolean => {
      if (!open) return false;
      got.push(event);
      return true;
    },
  };
}

function tags(events: ReleaseEvent[]): string[] {
  return events.map((e) => e.tag);
}

describe("createReleaseDelivery", () => {
  it("holds an event until a phone is connected, then sends it once", () => {
    const d = createReleaseDelivery({ cap: 5, busy: () => false });
    d.add(release("v1"), "C:/w");
    expect(d.pending()).toBe(1);
    const p = phone();
    d.attach("a", p.send);
    expect(tags(p.got)).toEqual(["v1"]);
    expect(d.pending()).toBe(0);
    d.flush();
    expect(tags(p.got)).toEqual(["v1"]);
  });

  it("holds an event while its repo has a turn running, and sends it once the repo is idle", () => {
    let busy = true;
    const d = createReleaseDelivery({ cap: 5, busy: () => busy });
    const p = phone();
    d.attach("a", p.send);
    d.add(release("v1"), "C:/w");
    expect(p.got).toEqual([]);
    busy = false;
    d.flush();
    expect(tags(p.got)).toEqual(["v1"]);
  });

  it("keeps at most five undelivered events, and drops the oldest", () => {
    const d = createReleaseDelivery({ cap: 5, busy: () => false });
    for (let i = 1; i <= 6; i++) d.add(release(`v${i}`), "C:/w");
    expect(d.pending()).toBe(5);
    const p = phone();
    d.attach("a", p.send);
    expect(tags(p.got)).toEqual(["v2", "v3", "v4", "v5", "v6"]);
  });

  it("sends each event to every connected phone", () => {
    const d = createReleaseDelivery({ cap: 5, busy: () => false });
    const a = phone();
    const b = phone();
    d.attach("a", a.send);
    d.attach("b", b.send);
    d.add(release("v1"), "C:/w");
    expect(tags(a.got)).toEqual(["v1"]);
    expect(tags(b.got)).toEqual(["v1"]);
  });

  it("does not count a closed socket as a delivery, and sends to the next phone", () => {
    const d = createReleaseDelivery({ cap: 5, busy: () => false });
    const gone = phone(false);
    d.attach("gone", gone.send);
    d.add(release("v1"), "C:/w");
    expect(d.pending()).toBe(1);
    const p = phone();
    d.attach("next", p.send);
    expect(tags(p.got)).toEqual(["v1"]);
  });
});
