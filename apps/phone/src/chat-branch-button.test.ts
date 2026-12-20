import { beforeEach, describe, expect, it } from "vitest";
import { renderChat } from "../www/chat-ui.js";

/** Minimal element stand-in: renderChat only needs innerHTML, children and a few DOM methods. */
function makeEl() {
  const el: Record<string, unknown> & { children: unknown[]; innerHTML: string } = {
    dataset: {},
    children: [],
    innerHTML: "",
    className: "",
    style: {},
    hidden: false,
    replaceChildren(...kids: unknown[]) {
      el.children = kids;
    },
    appendChild(kid: unknown) {
      el.children.push(kid);
      return kid;
    },
    querySelector() {
      return makeEl();
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    getAttribute() {
      return null;
    },
    closest() {
      return null;
    },
  };
  return el;
}

const items = [
  { k: "human", t: "plan it", body: "plan it", program: "Antigravity" },
  {
    k: "assistant",
    t: "plan ready",
    body: "plan ready",
    program: "Antigravity",
    branch: { leg: "antigravity", atMessageId: "m-9" },
  },
  { k: "assistant", t: "no id", body: "no id", program: "Cursor" },
];

describe("the branch button on a reply", () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>).document = {
      createElement: () => makeEl(),
      getElementById: () => null,
    };
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: () => null,
      setItem: () => {},
    };
  });

  it("is drawn on a reply the host can branch, with the leg and the message id", () => {
    const itemsEl = makeEl();
    renderChat(items, itemsEl, makeEl(), {
      canBranchItem: (it: { branch?: unknown }) => Boolean(it.branch),
    });
    const branched = (itemsEl.children[1] as { innerHTML: string }).innerHTML;
    expect(branched).toContain('data-branch-from="m-9"');
    expect(branched).toContain('data-branch-leg="antigravity"');
    expect((itemsEl.children[2] as { innerHTML: string }).innerHTML).not.toContain(
      "data-branch-from",
    );
  });

  it("is not drawn when the renderer is not told the reply can be branched", () => {
    const itemsEl = makeEl();
    renderChat(items, itemsEl, makeEl(), {});
    expect((itemsEl.children[1] as { innerHTML: string }).innerHTML).not.toContain(
      "data-branch-from",
    );
  });
});
