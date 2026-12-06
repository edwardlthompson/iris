import type { PageSession } from "./actions.js";
import { findBrowserPath } from "./playwright-driver.js";
import { PAGE_TIMEOUT_MS } from "./read.js";

/**
 * Opens a page in a headless Chrome or Edge and keeps it open for one run of actions. Every request the page makes goes
 * through `allowRequest`, and a refused one is aborted. The caller closes the session when the run ends.
 */
export async function openPageSession(opts: {
  startUrl: string;
  allowRequest: (url: string) => boolean;
  executablePath?: string | null;
  timeoutMs?: number;
}): Promise<PageSession> {
  const executablePath = opts.executablePath ?? findBrowserPath();
  if (!executablePath) {
    throw new Error(
      "No Chrome or Edge was found on this computer. Install one, or set IRIS_BROWSER_PATH.",
    );
  }
  const timeout = opts.timeoutMs ?? PAGE_TIMEOUT_MS;
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath, headless: true, timeout });
  try {
    const context = await browser.newContext({ acceptDownloads: false, serviceWorkers: "block" });
    const page = await context.newPage();
    await page.route("**/*", (route) =>
      opts.allowRequest(route.request().url()) ? route.continue() : route.abort("blockedbyclient"),
    );
    await page.goto(opts.startUrl, { waitUntil: "domcontentloaded", timeout });
    const session: PageSession = {
      currentUrl: () => page.url(),
      async perform(action) {
        if (action.op === "click") await page.click(action.selector, { timeout });
        if (action.op === "type") await page.fill(action.selector, action.text, { timeout });
        if (action.op !== "read")
          await page.waitForLoadState("domcontentloaded", { timeout }).catch(() => undefined);
        return page.innerText("body", { timeout });
      },
      async isSecret(selector) {
        const type = await page.locator(selector).first().getAttribute("type", { timeout });
        return type?.toLowerCase() === "password";
      },
      async close() {
        await browser.close();
      },
    };
    return session;
  } catch (err) {
    await browser.close();
    throw err;
  }
}
