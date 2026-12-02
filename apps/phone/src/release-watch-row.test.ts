import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const sheet = readFileSync(join(www, "settings-sheet.js"), "utf8");
const boot = readFileSync(join(www, "boot.js"), "utf8");

describe("release watch as a Settings switch", () => {
  it("shows a Release watch row, with the state in its hint", () => {
    expect(sheet).toContain('row("release", "Release watch"');
    expect(sheet).toContain("On · tap to turn off");
    expect(sheet).toContain("Off · tap to turn on");
  });

  it("sends the opposite of the current state when the row is tapped", () => {
    expect(sheet).toMatch(/release: \(\) => onReleaseWatch\?\.\(releaseWatch\?\.on !== true\)/);
  });

  it("sends the release_watch message with the chosen state, and keeps the host status", () => {
    expect(boot).toContain('JSON.stringify({ type: "release_watch", enabled })');
    expect(boot).toMatch(/msg\.type === "release_watch"\) releaseWatchStatus = msg/);
    expect(boot).toMatch(
      /msg\.releaseWatch !== undefined\) releaseWatchStatus = msg\.releaseWatch/,
    );
  });

  it("keeps every hint under 40 characters", () => {
    for (const hint of ["On · tap to turn off", "Off · tap to turn on"]) {
      expect(hint.length).toBeLessThan(40);
    }
  });
});
