import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { settledLine } from "../www/live-edit-ui.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const liveEdit = readFileSync(join(www, "live-edit-ui.js"), "utf8");
const NOW = Date.parse("2026-12-01T12:00:00.000Z");

describe("the settled counter sits at the end of the feed", () => {
  it("has no Settled text in the header, which keeps only the state pill", () => {
    const head = liveEdit.slice(
      liveEdit.indexOf("function headHtml"),
      liveEdit.indexOf("/** The categories shown"),
    );
    expect(head).not.toContain("Settled");
    expect(head).toContain(">Idle<");
  });

  it("gives the settled time as the last feed line once a run has settled", () => {
    expect(settledLine({ busy: false, updatedAt: NOW - 2 * 60_000 }, false, NOW)).toBe(
      "Settled · 2m ago",
    );
  });

  it("gives no settled line while a run is busy, or its text is still typing out", () => {
    expect(settledLine({ busy: true, updatedAt: NOW }, false, NOW)).toBeNull();
    expect(settledLine({ busy: false, updatedAt: NOW }, true, NOW)).toBeNull();
  });

  it("gives no settled line without a time", () => {
    expect(settledLine({ busy: false }, false, NOW)).toBeNull();
    expect(settledLine(null, false, NOW)).toBeNull();
  });

  it("places the line as the feed's last child after each paint", () => {
    expect(liveEdit).toContain('feedEl.querySelector(".leSettled")?.remove()');
    expect(liveEdit).toMatch(/insertAdjacentHTML\("beforeend", `<div class="leSettled">/);
  });
});
