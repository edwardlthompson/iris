import { describe, expect, it } from "vitest";
import {
  CELEBRATE_MS,
  CELEBRATED_KEEP,
  CONFETTI_COLORS,
  cheerNotes,
  confettiPieces,
  failureNote,
  finishedNote,
  parseTags,
  planCelebration,
  releaseKey,
  rememberTag,
  shouldCelebrate,
} from "../www/celebrate-logic.js";
import { createCelebrator } from "../www/celebrate.js";

const finished = {
  v: 1,
  type: "release",
  repo: "acme/widget",
  tag: "v1.2.0",
  name: "v1.2.0",
  url: "https://github.com/acme/widget/releases/tag/v1.2.0",
  outcome: "finished",
  at: "2026-11-30T10:05:00.000Z",
};
const failed = { ...finished, tag: "v1.4.0", outcome: "failed" };

describe("which releases celebrate", () => {
  it("celebrates a finished release once per repo and tag", () => {
    expect(shouldCelebrate(finished, [])).toBe(true);
    expect(shouldCelebrate(finished, rememberTag([], finished))).toBe(false);
    expect(shouldCelebrate({ ...finished, repo: "acme/other" }, rememberTag([], finished))).toBe(
      true,
    );
  });

  it("never celebrates a failed release", () => {
    expect(shouldCelebrate(failed, [])).toBe(false);
  });

  it("keys a release by repo and tag", () => {
    expect(releaseKey(finished)).toBe("acme/widget#v1.2.0");
  });

  it("keeps only the newest celebrated tags", () => {
    let tags: string[] = [];
    for (let i = 0; i < CELEBRATED_KEEP + 5; i++)
      tags = rememberTag(tags, { ...finished, tag: `v${i}` });
    expect(tags).toHaveLength(CELEBRATED_KEEP);
    expect(tags).not.toContain("acme/widget#v0");
  });

  it("reads stored tags defensively", () => {
    expect(parseTags('["acme/widget#v1",7]')).toEqual(["acme/widget#v1"]);
    expect(parseTags("{not json")).toEqual([]);
    expect(parseTags("null")).toEqual([]);
  });
});

describe("the feed text", () => {
  it("names a finished release, and a failed one", () => {
    expect(finishedNote(finished)).toBe("acme/widget v1.2.0 is out");
    expect(failureNote(failed)).toBe("Release failed: acme/widget v1.4.0");
  });
});

describe("when the celebration plays", () => {
  it("plays now while the app is in front", () => {
    expect(planCelebration({ event: finished, tags: [], hidden: false })).toEqual({
      action: "play",
    });
  });

  it("waits while the app is in the background", () => {
    expect(planCelebration({ event: finished, tags: [], hidden: true })).toEqual({
      action: "wait",
    });
  });

  it("does nothing for a tag already celebrated, or for a failure", () => {
    expect(
      planCelebration({ event: finished, tags: rememberTag([], finished), hidden: false }),
    ).toEqual({
      action: "none",
    });
    expect(planCelebration({ event: failed, tags: [], hidden: false })).toEqual({ action: "none" });
  });
});

describe("confetti and the cheer", () => {
  it("makes the requested number of pieces in the palette, all starting above the top edge", () => {
    let seed = 7;
    const rand = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const pieces = confettiPieces(120, rand);
    expect(pieces).toHaveLength(120);
    for (const p of pieces) {
      expect(CONFETTI_COLORS).toContain(p.color);
      expect(p.y).toBeLessThan(0);
    }
  });

  it("rises to a chord, and ends inside the three seconds", () => {
    const notes = cheerNotes();
    const arpeggio = notes.slice(0, 4);
    const starts = arpeggio.map((n) => n.start);
    const freqs = arpeggio.map((n) => n.freq);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect([...freqs].sort((a, b) => a - b)).toEqual(freqs);
    const end = Math.max(...notes.map((n) => n.start + n.dur));
    expect(end).toBeLessThan(CELEBRATE_MS / 1000);
  });
});

/** A page stand-in. The burst is turned off by reduced motion, and the sound by a null audio constructor. */
function page(hidden = false) {
  const listeners: Array<() => void> = [];
  const doc = {
    hidden,
    addEventListener: (_type: string, fn: () => void) => {
      listeners.push(fn);
    },
    body: { appendChild: () => undefined },
    createElement: () => ({
      style: {},
      setAttribute: () => undefined,
      getContext: () => null,
      remove: () => undefined,
    }),
  };
  const win = {
    matchMedia: () => ({ matches: true }),
    requestAnimationFrame: () => 0,
    innerWidth: 360,
    innerHeight: 740,
    devicePixelRatio: 1,
  };
  const stored = new Map<string, string>();
  const storage = {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => {
      stored.set(k, v);
    },
  };
  const notes: string[] = [];
  return { doc, win, storage, stored, notes, listeners, status: (t: string) => notes.push(t) };
}

/** An audio context the browser has not let play yet: it stays suspended after resume. */
class SuspendedAudio {
  state = "suspended";
  currentTime = 0;
  destination = {};
  async resume() {
    return undefined;
  }
  createOscillator() {
    return {
      type: "sine",
      frequency: { value: 0 },
      connect() {
        return this;
      },
      start() {},
      stop() {},
    };
  }
  createGain() {
    return {
      gain: {
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect() {
        return this;
      },
    };
  }
}

describe("the celebrator on the page", () => {
  it("plays once for a finished release, and remembers the tag", () => {
    const p = page();
    const c = createCelebrator({
      doc: p.doc,
      win: p.win,
      storage: p.storage,
      status: p.status,
      audioCtor: null,
    });
    c.onRelease(finished);
    c.onRelease(finished);
    expect(p.notes).toEqual(["acme/widget v1.2.0 is out"]);
    expect(p.stored.get("iris.celebrated")).toBe(JSON.stringify(["acme/widget#v1.2.0"]));
  });

  it("holds a release that arrives in the background, and plays it on the next foreground", () => {
    const p = page(true);
    const c = createCelebrator({
      doc: p.doc,
      win: p.win,
      storage: p.storage,
      status: p.status,
      audioCtor: null,
    });
    c.onRelease(finished);
    expect(p.notes).toEqual([]);
    p.doc.hidden = false;
    c.onForeground();
    expect(p.notes).toEqual(["acme/widget v1.2.0 is out"]);
  });

  it("shows a failed release as a note, and does not celebrate it", () => {
    const p = page();
    const c = createCelebrator({
      doc: p.doc,
      win: p.win,
      storage: p.storage,
      status: p.status,
      audioCtor: null,
    });
    c.onRelease(failed);
    expect(p.notes).toEqual(["Release failed: acme/widget v1.4.0"]);
    expect(p.stored.has("iris.celebrated")).toBe(false);
  });

  it("says once that the sound is blocked, and does not repeat it", async () => {
    const p = page();
    const c = createCelebrator({
      doc: p.doc,
      win: p.win,
      storage: p.storage,
      status: p.status,
      audioCtor: SuspendedAudio,
    });
    c.onRelease(finished);
    c.onRelease({ ...finished, tag: "v1.2.1" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(p.notes.filter((n) => n.startsWith("Tap"))).toEqual([
      "Tap the screen to hear the cheer.",
    ]);
  });
});
