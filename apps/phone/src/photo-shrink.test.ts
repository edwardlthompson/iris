import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MAX_SIDE, shrinkScale } from "../www/photo-shrink.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (file: string) => readFileSync(join(www, file), "utf8");

describe("a picture is shrunk before it is sent, the same way for the chat and the bots", () => {
  it("scales the longer side down to 1280 px and keeps the shape", () => {
    expect(MAX_SIDE).toBe(1280);
    expect(shrinkScale(3000, 1500)).toBeCloseTo(1280 / 3000, 10);
    expect(shrinkScale(640, 4000)).toBeCloseTo(1280 / 4000, 10);
  });

  it("never scales a picture that is already small enough up", () => {
    expect(shrinkScale(800, 600)).toBe(1);
    expect(shrinkScale(1280, 720)).toBe(1);
  });

  it("boot.js reads chat pictures with readPhoto and no longer defines its own shrink", () => {
    const boot = read("boot.js");
    expect(boot).toContain('import { readPhoto } from "./photo-shrink.js";');
    expect(boot).toContain("await readPhoto(file)");
    expect(boot).not.toMatch(/function shrinkImage\(/);
  });

  it("bots-tab.js reads bot pictures with the same readPhoto", () => {
    expect(read("bots-tab.js")).toContain('import { readPhoto } from "./photo-shrink.js";');
  });
});
