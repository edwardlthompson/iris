import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const boot = readFileSync(join(www, "boot.js"), "utf8");

describe("routing tier choices survive a restart", () => {
  it("reads the saved list at start and writes it on every change", () => {
    expect(boot).toContain('localStorage.getItem("iris.disabledTiers")');
    expect(boot).toContain('localStorage.setItem("iris.disabledTiers"');
  });

  it("hands the local list to a host that has none saved", () => {
    expect(boot).toMatch(/else if \(disabledTiers\.length\) \{[\s\S]*?pushTiers\(\);/);
  });

  it("only sends the list on an open socket", () => {
    expect(boot).toContain(
      'if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "prefs", disabledTiers }))',
    );
  });
});
