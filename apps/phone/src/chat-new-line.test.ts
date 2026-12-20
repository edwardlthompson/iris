// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM browser module
import {
  countUnreadChatItems,
  firstUnreadChatIndex,
  markUnseenDivider,
} from "../www/chat-new-line.js";

describe("coding chat unread detection (#113)", () => {
  const items = [
    { role: "user", body: "hi", ts: 100 },
    { role: "assistant", body: "hello", ts: 200 },
    { role: "user", body: "next", ts: 300 },
    { role: "assistant", body: "step 1", ts: 400 },
    { role: "tool", body: "step 2", ts: 500 },
  ];

  it("counts only assistant/live steps after lastReadAt (ignoring user turns)", () => {
    expect(firstUnreadChatIndex(items, 0)).toBe(-1);
    expect(firstUnreadChatIndex(items, 500)).toBe(-1);
    expect(firstUnreadChatIndex(items, 250)).toBe(3);
    expect(countUnreadChatItems(items, 250)).toBe(2);
    expect(countUnreadChatItems(items, 150)).toBe(3);
  });

  it("inserts the shared .chatNewLine divider above the first unread row", () => {
    const host = document.createElement("div");
    host.innerHTML = items.map((it) => `<div class="msg">${it.body}</div>`).join("");
    markUnseenDivider(host, items, 3);
    const sep = host.querySelector(".chatNewLine");
    expect(sep).not.toBeNull();
    expect(sep?.nextElementSibling?.textContent).toBe("step 1");
  });
});
