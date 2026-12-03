import { describe, expect, it } from "vitest";
import { renderQueue } from "../www/bars-ui.js";

const steps = [
  { title: "Read the config", status: "done" },
  { title: "Wire the menu", status: "in_progress" },
  { title: "Write tests", status: "todo" },
  { title: "Ship", status: "todo" },
];

/** A bar that remembers its HTML, and reports the plan menu the way the DOM does once it is on screen. */
function fakeBar() {
  const bar: {
    innerHTML: string;
    onclick: unknown;
    onScreenOpen: boolean | null;
    classList: { toggle(): void };
    querySelector(sel: string): { open: boolean } | null;
  } = {
    innerHTML: "",
    onclick: null,
    onScreenOpen: null,
    classList: { toggle() {} },
    querySelector(sel: string) {
      if (sel !== "details.planPill" || this.onScreenOpen === null) return null;
      return { open: this.onScreenOpen };
    },
  };
  return bar;
}

/** The reader opens or closes the plan menu, then the host polls and the bar is rebuilt. */
function poll(bar: ReturnType<typeof fakeBar>, planSteps = steps) {
  renderQueue(bar as never, { planSteps, busy: true });
  return bar.innerHTML;
}

describe("the Plan menu under the run card stays as the reader left it", () => {
  it("starts closed, as before", () => {
    const bar = fakeBar();
    expect(poll(bar)).toMatch(/<details class="planPill"><summary>/);
  });

  it("stays open when the host re-renders the bar while the reader has it open", () => {
    const bar = fakeBar();
    poll(bar);
    bar.onScreenOpen = true;
    for (let i = 0; i < 3; i += 1) {
      expect(
        poll(
          bar,
          steps.map((s, n) => ({ ...s, status: n < i ? "done" : s.status })),
        ),
      ).toMatch(/<details class="planPill" open>/);
      bar.onScreenOpen = true;
    }
  });

  it("stays closed after the reader closes it", () => {
    const bar = fakeBar();
    poll(bar);
    bar.onScreenOpen = true;
    poll(bar);
    bar.onScreenOpen = false;
    expect(poll(bar)).toMatch(/<details class="planPill"><summary>/);
  });

  it("still shows the progress count and the current step on the summary", () => {
    const html = poll(fakeBar());
    expect(html).toContain("Plan 1/4 · Wire the menu");
    expect(html).toContain('<div class="planRow">● Wire the menu</div>');
  });
});
