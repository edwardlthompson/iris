// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM browser module
import { bindJumpUnread, unreadCount } from "../www/jump-unread.js";

function thread(withLine: boolean) {
  const root = document.createElement("div");
  root.innerHTML =
    `<div class="msg">old</div>` +
    (withLine ? `<div class="chatNewLine"><span>New</span></div>` : "") +
    `<div class="msg">a</div><div class="msg">b</div><div class="msg">c</div>`;
  return root;
}

describe("jump to first unread (#114)", () => {
  it("counts the items after the New line", () => {
    expect(unreadCount(thread(true))).toBe(3);
    expect(unreadCount(thread(false))).toBe(0);
  });

  it("labels the button with the unread count and stays hidden with nothing unread", () => {
    const root = thread(false);
    const btn = document.createElement("button");
    btn.innerHTML = `↑<b class="unreadBadge" hidden></b>`;
    document.body.append(root, btn);
    bindJumpUnread(root, btn);
    expect(btn.classList.contains("show")).toBe(false);
    expect(btn.getAttribute("aria-label")).toBe("Jump to first unread");
  });

  it("supports bot thread (.botMsg) and Live view (.as) selectors", () => {
    const bot = document.createElement("div");
    bot.innerHTML = `<div class="botMsg">0</div><div class="chatNewLine"><span>New</span></div><div class="botMsg">1</div><div class="botMsg">2</div>`;
    expect(unreadCount(bot, ".botMsg")).toBe(2);
    const live = document.createElement("div");
    live.innerHTML = `<div class="as">0</div><div class="chatNewLine"><span>New</span></div><div class="as">1</div>`;
    expect(unreadCount(live, ".as")).toBe(1);
  });

  it("never loops when the button sits inside the observed scroller", async () => {
    const scroller = thread(false);
    const btn = document.createElement("button");
    btn.innerHTML = `↑<b class="unreadBadge" hidden></b>`;
    scroller.append(btn);
    document.body.append(scroller);
    bindJumpUnread(scroller, btn);
    await new Promise((r) => setTimeout(r, 20));
    expect(btn.querySelector(".unreadBadge")?.textContent).toBe("0");
    expect(btn.classList.contains("show")).toBe(false);
  });
});
