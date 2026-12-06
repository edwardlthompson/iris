import { describe, expect, it, vi } from "vitest";
import { PAGE_TEXT_LIMIT, readPageAsText, type BrowserDriver } from "./read.js";

const domains = ["example.com"];
const url = "https://example.com/";

type ReadOpts = { timeoutMs: number; maxChars: number; allowRequest: (u: string) => boolean };

function fakeDriver(text: string) {
  const readText = vi.fn<(url: string, opts: ReadOpts) => Promise<string>>(async () => text);
  return { readText, driver: { readText } as BrowserDriver };
}

describe("readPageAsText", () => {
  it("refuses a page outside the allowlist, and never opens it or asks the phone", async () => {
    const { readText, driver } = fakeDriver("never");
    const askPhone = vi.fn(async () => true);
    const out = await readPageAsText({
      url: "https://other.org/",
      domains,
      level: "turbo",
      askPhone,
      driver,
    });
    expect(out).toEqual({ ok: false, reason: expect.stringMatching(/allowlist/) });
    expect(readText).not.toHaveBeenCalled();
    expect(askPhone).not.toHaveBeenCalled();
  });

  it("asks the phone at Ask, and opens nothing when the owner says no", async () => {
    const { readText, driver } = fakeDriver("hello");
    const askPhone = vi.fn(async () => false);
    const out = await readPageAsText({ url, domains, level: "ask", askPhone, driver });
    expect(askPhone).toHaveBeenCalledWith(url);
    expect(out.ok).toBe(false);
    expect(readText).not.toHaveBeenCalled();
  });

  it("opens an approved page at Ask, and limits its requests to the allowlist", async () => {
    const { readText, driver } = fakeDriver("Example Domain");
    const out = await readPageAsText({
      url,
      domains,
      level: "ask",
      askPhone: async () => true,
      driver,
    });
    expect(out).toEqual({ ok: true, text: "Example Domain", truncated: false });
    const opts = readText.mock.calls[0]?.[1] as ReadOpts;
    expect(opts.maxChars).toBe(PAGE_TEXT_LIMIT);
    expect(opts.allowRequest("https://example.com/style.css")).toBe(true);
    expect(opts.allowRequest("https://tracker.net/p.gif")).toBe(false);
  });

  it("does not ask at Turbo, which runs fetches without asking", async () => {
    const { driver } = fakeDriver("hello");
    const askPhone = vi.fn(async () => false);
    const out = await readPageAsText({ url, domains, level: "turbo", askPhone, driver });
    expect(askPhone).not.toHaveBeenCalled();
    expect(out.ok).toBe(true);
  });

  it("caps the text and says that it was cut", async () => {
    const { driver } = fakeDriver("x".repeat(PAGE_TEXT_LIMIT + 50));
    const out = await readPageAsText({
      url,
      domains,
      level: "turbo",
      askPhone: async () => true,
      driver,
    });
    expect(out).toEqual({ ok: true, text: "x".repeat(PAGE_TEXT_LIMIT), truncated: true });
  });

  it("reports a driver failure as a reason, not a crash", async () => {
    const driver: BrowserDriver = {
      readText: async () => {
        throw new Error("No Chrome or Edge was found on this computer.");
      },
    };
    const out = await readPageAsText({
      url,
      domains,
      level: "turbo",
      askPhone: async () => true,
      driver,
    });
    expect(out).toEqual({ ok: false, reason: "No Chrome or Edge was found on this computer." });
  });
});
