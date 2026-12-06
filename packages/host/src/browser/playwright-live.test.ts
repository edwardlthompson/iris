import { describe, expect, it } from "vitest";
import { playwrightDriver } from "./playwright-driver.js";
import { readPageAsText } from "./read.js";

/**
 * Opens one real public page through Chrome or Edge on this computer. It runs only when IRIS_LIVE_BROWSER=1, because it
 * needs a browser already installed. It downloads nothing, and it sends only the request for the public page.
 */
describe.skipIf(process.env.IRIS_LIVE_BROWSER !== "1")("live: browser read", () => {
  it("reads a public page as text, and refuses an address off the allowlist", async () => {
    const driver = playwrightDriver();
    const domains = ["example.com"];
    const askPhone = async () => true;
    const read = await readPageAsText({
      url: "https://example.com/",
      domains,
      level: "turbo",
      askPhone,
      driver,
    });
    expect(read.ok).toBe(true);
    if (read.ok) expect(read.text).toContain("Example Domain");
    const refused = await readPageAsText({
      url: "https://example.org/",
      domains,
      level: "turbo",
      askPhone,
      driver,
    });
    expect(refused.ok).toBe(false);
  }, 60_000);
});
