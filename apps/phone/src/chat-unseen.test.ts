import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CHAT_SEEN_KEY,
  NEW_LINE_TEXT,
  firstUnseenIndex,
  loadChatSeen,
  markChatSeen,
  saveChatSeen,
} from "../www/chat-unseen.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    store,
    storage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as unknown as Storage,
  };
}

describe("where the New line goes", () => {
  it("draws nothing for a chat with no record, nothing new, or a record past the end", () => {
    expect(firstUnseenIndex(undefined, 5)).toBe(-1);
    expect(firstUnseenIndex(5, 5)).toBe(-1);
    expect(firstUnseenIndex(7, 5)).toBe(-1);
    expect(firstUnseenIndex(-1, 5)).toBe(-1);
  });

  it("puts the line above the first item the person has not seen", () => {
    expect(firstUnseenIndex(3, 5)).toBe(3);
    expect(firstUnseenIndex(0, 1)).toBe(0);
  });

  it("uses the text the owner asked for", () => {
    expect(NEW_LINE_TEXT).toBe("-----New-----");
  });
});

describe("the seen record", () => {
  it("marks a chat seen up to its length, and gives back the same object when nothing changed", () => {
    const before = { c1: 2 };
    const after = markChatSeen(before, "c1", 4);
    expect(after).toEqual({ c1: 4 });
    expect(before).toEqual({ c1: 2 });
    expect(markChatSeen(after, "c1", 4)).toBe(after);
  });

  it("saves and loads, and bad storage reads as an empty record", () => {
    const { store, storage } = memoryStorage();
    saveChatSeen(storage, { c1: 4 });
    expect(store.get(CHAT_SEEN_KEY)).toBe('{"c1":4}');
    expect(loadChatSeen(storage)).toEqual({ c1: 4 });
    store.set(CHAT_SEEN_KEY, "not json");
    expect(loadChatSeen(storage)).toEqual({});
    expect(loadChatSeen(null as unknown as Storage)).toEqual({});
  });
});

describe("the phone draws the line on every chat render", () => {
  it("both chat render paths go through drawChat, which marks the line", () => {
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    expect(boot).toMatch(
      /drawChat\(lastChatMsg\.items \|\| \[\], itemsEl, emptyEl, chatRenderOptions\(lastChatMsg\)\)/,
    );
    expect(boot).toMatch(
      /drawChat\(msg\.items \|\| \[\], itemsEl, emptyEl, chatRenderOptions\(lastChatMsg\)\)/,
    );
    expect(boot).toMatch(/markUnseenDivider\(itemsEl, items, newLineSession\.at, opts\)/);
  });
});
