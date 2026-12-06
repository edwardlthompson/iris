import { existsSync } from "node:fs";
import type { BrowserDriver } from "./read.js";

/** Chrome or Edge, where Windows, macOS and Linux usually install them. Playwright drives the browser already here. */
const INSTALLED_BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

/**
 * The browser to open pages with: IRIS_BROWSER_PATH when it is set, otherwise the first Chrome or Edge that is installed.
 * Null when none is. Nothing is downloaded.
 */
export function findBrowserPath(
  env: NodeJS.ProcessEnv = process.env,
  exists: (path: string) => boolean = existsSync,
): string | null {
  const override = env.IRIS_BROWSER_PATH?.trim();
  if (override) return override;
  const perUser = env.LOCALAPPDATA
    ? [`${env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`]
    : [];
  return [...perUser, ...INSTALLED_BROWSERS].find((p) => exists(p)) ?? null;
}

/**
 * A driver that opens each page in a new headless browser and closes it after the read. Every request the page makes goes
 * through `allowRequest`, and a refused one is aborted. The browser comes from `opts` or from findBrowserPath.
 */
export function playwrightDriver(opts: { executablePath?: string | null } = {}): BrowserDriver {
  return {
    async readText(url, { timeoutMs, maxChars, allowRequest }) {
      const executablePath = opts.executablePath ?? findBrowserPath();
      if (!executablePath) {
        throw new Error(
          "No Chrome or Edge was found on this computer. Install one, or set IRIS_BROWSER_PATH.",
        );
      }
      const { chromium } = await import("playwright-core");
      const browser = await chromium.launch({ executablePath, headless: true, timeout: timeoutMs });
      try {
        const context = await browser.newContext({
          acceptDownloads: false,
          serviceWorkers: "block",
        });
        const page = await context.newPage();
        await page.route("**/*", (route) =>
          allowRequest(route.request().url()) ? route.continue() : route.abort("blockedbyclient"),
        );
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
        const text = await page.innerText("body", { timeout: timeoutMs });
        return text.slice(0, maxChars + 1);
      } finally {
        await browser.close();
      }
    },
  };
}
