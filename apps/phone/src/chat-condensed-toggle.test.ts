import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { condenseTurns, renderChat } from "../www/chat-ui.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const boot = readFileSync(join(www, "boot.js"), "utf8");

/** Minimal element stand-in: renderChat only needs dataset, innerHTML, children and a few DOM methods. */
function makeEl() {
  const el: Record<string, unknown> & {
    dataset: Record<string, string>;
    children: unknown[];
    innerHTML: string;
    onclick: ((ev: unknown) => void) | null;
  } = {
    dataset: {},
    children: [],
    innerHTML: "",
    onclick: null,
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
    setAttribute(key: string, value: string) {
      el[key] = value;
    },
    removeAttribute(key: string) {
      delete el[key];
    },
    getAttribute(key: string) {
      return (el[key] as string) ?? null;
    },
    closest() {
      return null;
    },
  };
  return el;
}

const items = [
  {
    k: "human",
    t: "first prompt",
    program: "Cursor",
    model: "gpt-5",
    time: "10:00",
    body: "first prompt",
  },
  { k: "assistant", t: "middle", program: "Venice Pool", time: "10:01", body: "middle reply" },
  { k: "assistant", t: "final", program: "Venice Pool", time: "10:02", body: "final reply" },
];

/** Fire the delegated click handler the way the browser would for the in-message toggle. */
function clickToggle(itemsEl: ReturnType<typeof makeEl>) {
  const target = {
    closest: (sel: string) => (sel === "[data-condensed-toggle]" ? {} : null),
  };
  itemsEl.onclick?.({ target });
}

describe("toggling Condensed On/Off", () => {
  beforeEach(() => {
    // chat-ui.js touches the DOM only inside renderChat, so stubbing here is enough.
    (globalThis as Record<string, unknown>).document = {
      createElement: () => makeEl(),
      getElementById: () => null,
    };
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: () => null,
      setItem: () => {},
    };
  });

  it("repaints the thread on every toggle even when the item list is unchanged", () => {
    const itemsEl = makeEl();
    const emptyEl = makeEl();
    let condensed = false;
    const draw = () =>
      renderChat(items, itemsEl, emptyEl, {
        condensed,
        onToggleCondensed: () => {
          condensed = !condensed;
          draw();
        },
      });

    draw();
    expect(itemsEl.children.length).toBe(3);
    expect((itemsEl.children[0] as ReturnType<typeof makeEl>).innerHTML).toContain(
      ">Condensed</button>",
    );

    clickToggle(itemsEl);
    expect(condensed).toBe(true);
    // Condensed keeps only the first prompt and the final reply.
    expect(itemsEl.children.length).toBe(2);
    expect((itemsEl.children[0] as ReturnType<typeof makeEl>).innerHTML).toContain(
      ">Full</button>",
    );

    clickToggle(itemsEl);
    expect(condensed).toBe(false);
    expect(itemsEl.children.length).toBe(3);

    // A second cycle must not be swallowed by the render signature cache.
    clickToggle(itemsEl);
    expect(condensed).toBe(true);
    expect(itemsEl.children.length).toBe(2);
  });

  it("keeps every turn's prompt and reply when condensed, once the host is idle", () => {
    const turns = [
      { k: "human", t: "one", body: "prompt one" },
      { k: "tool", t: "step", body: "step", tool: true },
      { k: "assistant", t: "reply one", body: "reply one" },
      { k: "human", t: "two", body: "prompt two" },
      { k: "assistant", t: "mid", body: "mid" },
      { k: "assistant", t: "reply two", body: "reply two" },
      { k: "human", t: "three", body: "prompt three" },
    ];
    const itemsEl = makeEl();
    renderChat(turns, itemsEl, makeEl(), { condensed: true, busy: false });
    // Three prompts, and the two replies that were finished. The open third turn has no reply yet.
    expect(itemsEl.children.length).toBe(5);
    const bodies = itemsEl.children.map((row) => (row as ReturnType<typeof makeEl>).innerHTML);
    expect(bodies.filter((h) => h.includes("prompt one")).length).toBe(1);
    expect(bodies.filter((h) => h.includes("prompt three")).length).toBe(1);
    expect(bodies.some((h) => h.includes("reply one"))).toBe(true);
    expect(bodies.some((h) => h.includes("reply two"))).toBe(true);
    expect(bodies.some((h) => h.includes("mid"))).toBe(false);
  });

  it("condenseTurns keeps prompts and final replies only, in order", () => {
    const h = (t: string) => ({ k: "human", t });
    const a = (t: string) => ({ k: "assistant", t });
    const tool = { k: "tool", t: "step", tool: true };
    expect(condenseTurns([h("a"), tool, a("a1"), h("b"), a("b1"), a("b2")])).toEqual([
      h("a"),
      a("a1"),
      h("b"),
      a("b2"),
    ]);
    // A turn with no reply yet keeps just its prompt.
    expect(condenseTurns([h("a"), a("a1"), h("b")])).toEqual([h("a"), a("a1"), h("b")]);
    // A list with no prompt is returned as it is.
    const loose = [a("x"), a("y")];
    expect(condenseTurns(loose)).toBe(loose);
  });

  it("does not reference undeclared handler bindings in the toggle path", () => {
    // The original bug: shorthand { onOpenFile, onFixFailure, onEscalate, onStop }
    // referenced bindings that never existed, throwing ReferenceError on toggle.
    expect(boot).not.toMatch(/^\s*onOpenFile,\s*$/m);
    expect(boot).not.toMatch(/^\s*onFixFailure,\s*$/m);
    expect(boot).not.toMatch(/^\s*onEscalate,\s*$/m);
    expect(boot).not.toMatch(/^\s*onStop,\s*$/m);
  });

  it("drives both the header button and in-message toggle through one shared handler", () => {
    expect(boot).toMatch(/function chatRenderOptions\(/);
    expect(boot).toMatch(/onToggleCondensed: toggleChatCondensed/);
    expect(boot).toMatch(/chatCondensedBtn\.addEventListener\("click", toggleChatCondensed\)/);
    // The header button used to re-render into non-existent #chatItems / #chatEmpty nodes.
    expect(boot).not.toContain('getElementById("chatItems")');
    expect(boot).not.toContain('getElementById("chatEmpty")');
  });

  it("guards localStorage so a restricted origin cannot throw on toggle", () => {
    const toggle = /function toggleChatCondensed\(\) \{[\s\S]*?\n\}/.exec(boot)?.[0] ?? "";
    expect(toggle).toMatch(/try \{\s*localStorage\.setItem/);
    expect(toggle).toMatch(/catch \{/);
  });
});
