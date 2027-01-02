import { afterEach, describe, expect, it, vi } from "vitest";
import { dismissPairApprovalPopup, showPairApprovalPopup } from "../www/devices-sheet.js";

class FakeEl {
  children: FakeEl[] = [];
  attrs: Record<string, string> = {};
  textContent = "";
  className = "";
  id = "";
  listeners: Record<string, Array<() => void>> = {};
  removed = false;
  focused = false;
  constructor(public tagName: string) {}
  setAttribute(k: string, v: string) {
    this.attrs[k] = v;
    if (k === "id") this.id = v;
    if (k === "class") this.className = v;
  }
  append(...nodes: FakeEl[]) {
    this.children.push(...nodes);
  }
  addEventListener(ev: string, fn: () => void) {
    (this.listeners[ev] ??= []).push(fn);
  }
  click() {
    for (const fn of this.listeners.click ?? []) fn();
  }
  focus() {
    this.focused = true;
  }
  remove() {
    this.removed = true;
    const idx = fakeBody.children.indexOf(this);
    if (idx >= 0) fakeBody.children.splice(idx, 1);
  }
  findButton(label: string): FakeEl | undefined {
    if (this.tagName === "button" && this.textContent === label) return this;
    for (const c of this.children) {
      const hit = c.findButton(label);
      if (hit) return hit;
    }
    return undefined;
  }
}

const fakeBody = new FakeEl("body");
const fakeDoc = {
  body: fakeBody,
  createElement: (tag: string) => new FakeEl(tag),
  getElementById: (id: string) => fakeBody.children.find((c) => c.id === id) ?? null,
};

afterEach(() => {
  dismissPairApprovalPopup();
  fakeBody.children.length = 0;
  delete (globalThis as { document?: unknown }).document;
});

describe("pairing approval popup", () => {
  it("renders a safe alertdialog and sends pair_decide allow=true on Allow", () => {
    globalThis.document = fakeDoc as unknown as Document;
    const send = vi.fn();
    const card = showPairApprovalPopup(
      { id: "req-1", label: "<script>alert(1)</script> OP12", expiresAt: Date.now() + 60_000 },
      send,
    ) as unknown as FakeEl;
    expect(card).not.toBeNull();
    expect(card.attrs.role).toBe("alertdialog");
    expect(card.children[1]?.textContent).toBe("<script>alert(1)</script> OP12");

    const allow = card.findButton("Allow");
    expect(allow).toBeDefined();
    allow?.click();
    expect(send).toHaveBeenCalledWith({ type: "pair_decide", id: "req-1", allow: true });
    expect(fakeBody.children).toHaveLength(0);
  });

  it("supports Deny, Open Devices, and id-scoped dismissal", () => {
    globalThis.document = fakeDoc as unknown as Document;
    const send = vi.fn();
    const onOpenDevices = vi.fn();
    const card = showPairApprovalPopup(
      { id: "req-2", label: "Android 16 · CPH2583", expiresAt: Date.now() + 60_000 },
      send,
      { onOpenDevices },
    ) as unknown as FakeEl;

    expect(dismissPairApprovalPopup("other-id")).toBe(false);
    expect(fakeBody.children).toHaveLength(1);

    card.findButton("Deny")?.click();
    expect(send).toHaveBeenCalledWith({ type: "pair_decide", id: "req-2", allow: false });
    expect(fakeBody.children).toHaveLength(0);

    const card2 = showPairApprovalPopup(
      { id: "req-3", label: "Tablet", expiresAt: Date.now() + 60_000 },
      send,
      { onOpenDevices },
    ) as unknown as FakeEl;
    card2.findButton("Open Devices")?.click();
    expect(onOpenDevices).toHaveBeenCalledTimes(1);
    expect(fakeBody.children).toHaveLength(0);
  });
});
