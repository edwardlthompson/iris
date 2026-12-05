import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindLongPressCopy,
  copyText,
  LONG_PRESS_MS,
  MOVE_TOLERANCE_PX,
} from "../www/message-copy.js";

type PressEvent = {
  button?: number;
  clientX?: number;
  clientY?: number;
  preventDefault?: () => void;
};
type Listener = (ev: PressEvent) => void;

/** A stand-in element that records its listeners, so a press can be driven without a DOM. */
function fakeElement() {
  const listeners = new Map<string, Listener[]>();
  return {
    addEventListener(type: string, fn: Listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((f) => f !== fn),
      );
    },
    fire(type: string, ev: PressEvent = {}) {
      const event = { button: 0, clientX: 0, clientY: 0, preventDefault: () => {}, ...ev };
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
    listenerCount() {
      return [...listeners.values()].reduce((n, list) => n + list.length, 0);
    },
  };
}

describe("copyText", () => {
  it("copies through the clipboard API", async () => {
    const writeText = vi.fn(async () => {});
    expect(await copyText("the whole reply", { clipboard: { writeText }, doc: null })).toBe(true);
    expect(writeText).toHaveBeenCalledWith("the whole reply");
  });

  it("copies nothing for empty text", async () => {
    const writeText = vi.fn(async () => {});
    expect(await copyText("", { clipboard: { writeText }, doc: null })).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("reports a refused write as not copied when there is no page to fall back on", async () => {
    const writeText = async () => {
      throw new Error("denied");
    };
    expect(await copyText("text", { clipboard: { writeText }, doc: null })).toBe(false);
  });

  it("falls back to a hidden text area and the copy command when the clipboard API is missing", async () => {
    let selected = false;
    const appended: unknown[] = [];
    const removed: unknown[] = [];
    const area = {
      value: "",
      style: {} as Record<string, string>,
      setAttribute: () => {},
      select: () => {
        selected = true;
      },
      remove: () => {
        removed.push(area);
      },
    };
    const doc = {
      body: { appendChild: (node: unknown) => appended.push(node) },
      createElement: () => area,
      execCommand: (command: string) => command === "copy",
    };
    expect(
      await copyText("fallback text", { clipboard: null, doc: doc as unknown as Document }),
    ).toBe(true);
    expect(area.value).toBe("fallback text");
    expect(selected).toBe(true);
    expect(appended).toEqual([area]);
    expect(removed).toEqual([area]);
  });
});

describe("bindLongPressCopy", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("copies the whole text after a long press, and reports it", async () => {
    const el = fakeElement();
    const copy = vi.fn(async () => true);
    const onCopied = vi.fn();
    bindLongPressCopy(el as unknown as EventTarget, {
      getText: () => "the whole reply",
      copy,
      onCopied,
    });
    el.fire("pointerdown", { clientX: 10, clientY: 10 });
    await vi.advanceTimersByTimeAsync(LONG_PRESS_MS);
    expect(copy).toHaveBeenCalledWith("the whole reply");
    expect(onCopied).toHaveBeenCalledWith(true);
  });

  it("does nothing on a quick tap", async () => {
    const el = fakeElement();
    const copy = vi.fn(async () => true);
    bindLongPressCopy(el as unknown as EventTarget, { getText: () => "x", copy });
    el.fire("pointerdown");
    await vi.advanceTimersByTimeAsync(LONG_PRESS_MS / 2);
    el.fire("pointerup");
    await vi.advanceTimersByTimeAsync(LONG_PRESS_MS);
    expect(copy).not.toHaveBeenCalled();
  });

  it("treats a drag past the tolerance as a scroll, not a press", async () => {
    const el = fakeElement();
    const copy = vi.fn(async () => true);
    bindLongPressCopy(el as unknown as EventTarget, { getText: () => "x", copy });
    el.fire("pointerdown", { clientX: 0, clientY: 0 });
    el.fire("pointermove", { clientX: MOVE_TOLERANCE_PX + 5, clientY: 0 });
    await vi.advanceTimersByTimeAsync(LONG_PRESS_MS);
    expect(copy).not.toHaveBeenCalled();
  });

  it("still copies when the finger wobbles within the tolerance", async () => {
    const el = fakeElement();
    const copy = vi.fn(async () => true);
    bindLongPressCopy(el as unknown as EventTarget, { getText: () => "x", copy });
    el.fire("pointerdown", { clientX: 0, clientY: 0 });
    el.fire("pointermove", { clientX: 2, clientY: 2 });
    await vi.advanceTimersByTimeAsync(LONG_PRESS_MS);
    expect(copy).toHaveBeenCalledWith("x");
  });

  it("ignores a secondary button, so a right-click still opens the menu", async () => {
    const el = fakeElement();
    const copy = vi.fn(async () => true);
    bindLongPressCopy(el as unknown as EventTarget, { getText: () => "x", copy });
    el.fire("pointerdown", { button: 2 });
    await vi.advanceTimersByTimeAsync(LONG_PRESS_MS);
    expect(copy).not.toHaveBeenCalled();
    const prevent = vi.fn();
    el.fire("contextmenu", { preventDefault: prevent });
    expect(prevent).not.toHaveBeenCalled();
  });

  it("blocks the system menu while a long press is in progress", () => {
    const el = fakeElement();
    bindLongPressCopy(el as unknown as EventTarget, {
      getText: () => "x",
      copy: async () => true,
    });
    el.fire("pointerdown", { clientX: 0, clientY: 0 });
    const prevent = vi.fn();
    el.fire("contextmenu", { preventDefault: prevent });
    expect(prevent).toHaveBeenCalled();
  });

  it("removes its listeners when detached", () => {
    const el = fakeElement();
    const detach = bindLongPressCopy(el as unknown as EventTarget, {
      getText: () => "x",
      copy: async () => true,
    });
    expect(el.listenerCount()).toBeGreaterThan(0);
    detach();
    expect(el.listenerCount()).toBe(0);
  });
});
