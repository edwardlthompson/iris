import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { resolveSecretForOrigin } from "./browser/secrets.js";
import {
  resolveExternalVaultSecret,
  type ExternalVaultProvider,
} from "./browser/external-vault.js";
import { isSafePublicUrl } from "./pool-web.js";

const BROWSER_CANDIDATES = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH || "",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application\\msedgewebview2.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

function saveBrowserShot(png: Buffer): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "browser-shots");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `shot-${Date.now()}.png`);
  writeFileSync(file, png);
  return file;
}

function findBrowserExe(): string | undefined {
  return BROWSER_CANDIDATES.find((p) => existsSync(p));
}

export type BrowserActionInput = {
  action:
    | "navigate"
    | "extract"
    | "click"
    | "fill"
    | "secure_fill"
    | "screenshot"
    | "verify_ui"
    | "takeover"
    | "trace_start"
    | "trace_stop";
  url?: string;
  selector?: string;
  text?: string;
  botId?: string;
  field?: "username" | "password" | "token";
  vaultProvider?: ExternalVaultProvider;
  vaultItem?: string;
  waitMs?: number;
};

type PageHandle = {
  goto: (u: string, o?: unknown) => Promise<unknown>;
  title: () => Promise<string>;
  url: () => string;
  innerText: (sel: string) => Promise<string>;
  click: (sel: string) => Promise<void>;
  fill: (sel: string, v: string) => Promise<void>;
  waitForTimeout: (ms: number) => Promise<void>;
  screenshot: (o?: unknown) => Promise<Buffer>;
  on?: (ev: string, fn: (arg: unknown) => void) => void;
};

let activeBrowser: {
  close: () => Promise<void>;
  newContext?: () => Promise<ContextHandle>;
} | null = null;
type ContextHandle = {
  newPage: () => Promise<PageHandle>;
  tracing?: {
    start: (o: unknown) => Promise<void>;
    stop: (o: { path: string }) => Promise<void>;
  };
};
let activeContext: ContextHandle | null = null;
let activePage: PageHandle | null = null;
let tracingActive = false;
const consoleErrors: string[] = [];
const networkErrors: string[] = [];
let takeoverResolver: (() => void) | null = null;

/** Resolve a paused browser Human Takeover gate so the agent resumes. */
export function resolveBrowserTakeover(): boolean {
  if (!takeoverResolver) return false;
  const fn = takeoverResolver;
  takeoverResolver = null;
  fn();
  return true;
}

/** Pause execution until the user clicks Resume in Iris (e.g. after solving login/2FA/CAPTCHA). */
export function waitForHumanTakeover(timeoutMs = 180_000): Promise<boolean> {
  return new Promise((res) => {
    const t = setTimeout(() => {
      takeoverResolver = null;
      res(false);
    }, timeoutMs);
    takeoverResolver = () => {
      clearTimeout(t);
      res(true);
    };
  });
}

function attachDiagnostics(page: PageHandle): void {
  page.on?.("pageerror", (err) => {
    if (consoleErrors.length < 40) consoleErrors.push(String(err));
  });
  page.on?.("console", (msg: unknown) => {
    const m = msg as { type?: () => string; text?: () => string };
    if (m.type?.() === "error" && consoleErrors.length < 40)
      consoleErrors.push(m.text?.() || "console.error");
  });
  page.on?.("response", (resp: unknown) => {
    const r = resp as { status?: () => number; url?: () => string };
    if ((r.status?.() ?? 200) >= 400 && networkErrors.length < 40) {
      networkErrors.push(`${r.status?.()} ${r.url?.() || ""}`);
    }
  });
}

/** Headless browser automation with console/network verification and Human Takeover pause/resume. */
export async function runBrowserAction(input: BrowserActionInput): Promise<string> {
  const exe = findBrowserExe();
  if (input.action === "takeover") {
    if (exe && activeBrowser) {
      await activeBrowser.close().catch(() => {});
      activeBrowser = null;
      activePage = null;
    }
    if (exe) {
      try {
        const pw = (await import("playwright-core")) as unknown as {
          chromium: {
            launch: (
              o: unknown,
            ) => Promise<{ newPage: () => Promise<PageHandle>; close: () => Promise<void> }>;
          };
        };
        activeBrowser = await pw.chromium.launch({ executablePath: exe, headless: false });
        activePage = await (
          activeBrowser as unknown as { newPage: () => Promise<PageHandle> }
        ).newPage();
        attachDiagnostics(activePage);
        if (input.url && isSafePublicUrl(input.url)) {
          await activePage
            .goto(input.url, { waitUntil: "domcontentloaded", timeout: 15_000 })
            .catch(() => {});
        }
      } catch {
        /* continue waiting for human takeover even if headed browser cannot open */
      }
    }
    const ok = await waitForHumanTakeover(input.waitMs ?? 120_000);
    return ok ? "Human takeover completed; resuming automation." : "Human takeover timed out.";
  }
  if (!exe) {
    return "Browser automation unavailable: no Chrome/Edge executable found (set PLAYWRIGHT_EXECUTABLE_PATH).";
  }
  try {
    if (!activePage) {
      const pw = (await import("playwright-core")) as unknown as {
        chromium: {
          launch: (
            o: unknown,
          ) => Promise<{ newPage: () => Promise<PageHandle>; close: () => Promise<void> }>;
        };
      };
      activeBrowser = await pw.chromium.launch({ executablePath: exe, headless: true });
      const b = activeBrowser as unknown as {
        newContext?: () => Promise<ContextHandle>;
        newPage: () => Promise<PageHandle>;
      };
      if (typeof b.newContext === "function") {
        activeContext = await b.newContext();
        activePage = await activeContext.newPage();
      } else {
        activeContext = null;
        activePage = await b.newPage();
      }
      attachDiagnostics(activePage);
    }
    const page = activePage;
    if (input.action === "trace_start") {
      if (!activeContext?.tracing) return "Playwright tracing unavailable on this browser context.";
      if (tracingActive) return "Trace recording is already active.";
      await activeContext.tracing.start({ screenshots: true, snapshots: true, sources: false });
      tracingActive = true;
      return "Playwright trace recording started (screenshots + DOM snapshots). Call trace_stop to save ZIP.";
    }
    if (input.action === "trace_stop") {
      if (!activeContext?.tracing || !tracingActive) return "No active Playwright trace recording.";
      const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "browser-shots");
      mkdirSync(dir, { recursive: true });
      const tracePath = join(dir, `trace-${Date.now()}.zip`);
      await activeContext.tracing.stop({ path: tracePath });
      tracingActive = false;
      return `Saved Playwright trace proof: ${tracePath}`;
    }
    if (input.action === "navigate" || input.action === "verify_ui") {
      if (!input.url || !isSafePublicUrl(input.url))
        return "Rejected: url must be a public http(s):// address.";
      consoleErrors.length = 0;
      networkErrors.length = 0;
      await page.goto(input.url, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.waitForTimeout(Math.min(5000, input.waitMs ?? 400));
      const text = await page.innerText("body").catch(() => "");
      if (input.action === "verify_ui") {
        const png = await page.screenshot({ type: "png" });
        const screenshotPath = saveBrowserShot(png);
        return JSON.stringify({
          url: page.url(),
          title: await page.title().catch(() => ""),
          consoleErrors: [...consoleErrors],
          networkErrors: [...networkErrors],
          screenshotBytes: png.length,
          screenshotPath,
          textSample: text.slice(0, 600),
        });
      }
      return `Navigated to ${page.url()} (${await page.title()})\n${text.slice(0, 4000)}`;
    }
    if (input.action === "extract")
      return (await page.innerText(input.selector || "body")).slice(0, 5000) || "(empty)";
    if (input.action === "click") {
      if (!input.selector) return "Rejected: selector required for click.";
      await page.click(input.selector);
      return `Clicked ${input.selector} (url: ${page.url()})`;
    }
    if (input.action === "fill") {
      if (!input.selector) return "Rejected: selector required for fill.";
      await page.fill(input.selector, String(input.text ?? ""));
      return `Filled ${input.selector}`;
    }
    if (input.action === "secure_fill") {
      if (!input.selector || !input.field) {
        return "Rejected: selector and field required for secure_fill.";
      }
      let val = input.botId ? resolveSecretForOrigin(input.botId, page.url(), input.field) : null;
      if (!val && input.vaultProvider && input.vaultItem) {
        val = await resolveExternalVaultSecret(input.vaultProvider, input.vaultItem, input.field);
      }
      if (!val) {
        return `No saved "${input.field}" secret found for this origin.`;
      }
      await page.fill(input.selector, val);
      // Never return or log secret values back to the model.
      return `Filled ${input.selector} using vaulted "${input.field}" credential.`;
    }
    if (input.action === "screenshot") {
      const buf = await page.screenshot({ type: "png" });
      const screenshotPath = saveBrowserShot(buf);
      return `Captured screenshot (${buf.length} bytes) at ${page.url()}: ${screenshotPath}`;
    }
    return `Unknown browser_action: ${String(input.action)}`;
  } catch (err) {
    return `Browser action failed: ${err instanceof Error ? err.message : String(err)}`.slice(
      0,
      500,
    );
  }
}

export async function closeBrowserAction(): Promise<void> {
  if (activeBrowser) {
    await activeBrowser.close().catch(() => {});
    activeBrowser = null;
    activeContext = null;
    activePage = null;
    tracingActive = false;
  }
}
