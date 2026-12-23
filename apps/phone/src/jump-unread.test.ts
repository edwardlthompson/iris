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

describe("the down arrow carries the same count as the up button", () => {
  /** happy-dom does no layout: pin the scroller to 0–300px and the New line's top edge to `top`. */
  function placeLine(root: HTMLElement, top: number) {
    const rect = (t: number, b: number) =>
      ({
        top: t,
        bottom: b,
        left: 0,
        right: 300,
        width: 300,
        height: b - t,
        x: 0,
        y: t,
        toJSON: () => ({}),
      }) as DOMRect;
    root.getBoundingClientRect = () => rect(0, 300);
    const line = root.querySelector(".chatNewLine") as HTMLElement;
    line.getBoundingClientRect = () => rect(top, top + 20);
  }

  function pair(root: HTMLElement) {
    const up = document.createElement("button");
    up.innerHTML = `↑<b class="unreadBadge" hidden></b>`;
    const down = document.createElement("button");
    down.setAttribute("aria-label", "Jump to the end of the chat");
    down.innerHTML = `↓<b class="unreadBadge" hidden></b>`;
    document.body.append(root, up, down);
    return { up, down };
  }

  it("shows the same unread count on the down arrow, and says so in its label", () => {
    const root = thread(true);
    const { up, down } = pair(root);
    placeLine(root, 500);
    bindJumpUnread(root, up, ".msg", { mirror: [down] });
    const downBadge = down.querySelector(".unreadBadge") as HTMLElement;
    expect(downBadge.textContent).toBe(up.querySelector(".unreadBadge")?.textContent);
    expect(downBadge.textContent).toBe("3");
    expect(downBadge.hidden).toBe(false);
    expect(down.getAttribute("aria-label")).toBe("Jump to the end of the chat, 3 unread");
    expect(down.classList.contains("show")).toBe(false);
  });

  it("hides the down arrow's badge while the New line is on screen, as the up button's is", () => {
    const root = thread(true);
    const { up, down } = pair(root);
    placeLine(root, 100);
    bindJumpUnread(root, up, ".msg", { mirror: [down] });
    expect((up.querySelector(".unreadBadge") as HTMLElement).hidden).toBe(true);
    expect((down.querySelector(".unreadBadge") as HTMLElement).hidden).toBe(true);
    expect(down.querySelector(".unreadBadge")?.textContent).toBe("3");
  });

  it("hides the down arrow's badge when nothing is unread, and leaves its label plain", () => {
    const root = thread(false);
    const { up, down } = pair(root);
    bindJumpUnread(root, up, ".msg", { mirror: [down] });
    const downBadge = down.querySelector(".unreadBadge") as HTMLElement;
    expect(downBadge.hidden).toBe(true);
    expect(downBadge.textContent).toBe("0");
    expect(down.getAttribute("aria-label")).toBe("Jump to the end of the chat");
  });

  it("caps both counts at 99+", () => {
    const root = document.createElement("div");
    root.innerHTML =
      `<div class="chatNewLine"><span>New</span></div>` +
      Array.from({ length: 120 }, (_, i) => `<div class="msg">${i}</div>`).join("");
    const { up, down } = pair(root);
    bindJumpUnread(root, up, ".msg", { mirror: [down] });
    expect(up.querySelector(".unreadBadge")?.textContent).toBe("99+");
    expect(down.querySelector(".unreadBadge")?.textContent).toBe("99+");
  });
});
