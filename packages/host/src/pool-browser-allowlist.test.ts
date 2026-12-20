import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { browserUrlDenial } from "./pool-policy.js";

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-browser-allow-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

function setAllow(allow: string[]): void {
  mkdirSync(join(root, ".iris"), { recursive: true });
  writeFileSync(join(root, ".iris", "permissions.json"), JSON.stringify({ network: { allow } }));
}

describe("the agent's browser follows the network allowlist (A-095)", () => {
  it("allows any page when the repo sets no allowlist", () => {
    expect(browserUrlDenial("https://anywhere.test/x", root)).toBeNull();
  });

  it("allows a page on a listed host, and refuses a page on a host that is not listed", () => {
    setAllow(["docs.example.com"]);
    expect(browserUrlDenial("https://docs.example.com/guide", root)).toBeNull();
    expect(browserUrlDenial("https://evil.test/", root)).toBe(
      "Host evil.test is not on the network allowlist in .iris/permissions.json",
    );
  });

  it("a wildcard entry covers its subdomains, and not a different domain", () => {
    setAllow(["*.example.com"]);
    expect(browserUrlDenial("https://a.b.example.com/", root)).toBeNull();
    expect(browserUrlDenial("https://example.org/", root)).not.toBeNull();
  });

  it("loopback pages are always allowed, as they are for commands", () => {
    setAllow(["docs.example.com"]);
    expect(browserUrlDenial("http://localhost:5173/", root)).toBeNull();
  });

  it("refuses an address that does not parse", () => {
    setAllow(["docs.example.com"]);
    expect(browserUrlDenial("not a url", root)).toBe("Rejected: url is not a valid address.");
  });

  it("an empty list counts as no limit, as it does for commands", () => {
    setAllow([]);
    expect(browserUrlDenial("https://anywhere.test/", root)).toBeNull();
  });
});
