import { needsPhoneApproval, type ApprovalLevel } from "../approval-ladder.js";
import { browseRefusal, requestAllowed } from "./allowlist.js";

/** The most text one read returns. A longer page is cut, and the result says so. */
export const PAGE_TEXT_LIMIT = 20_000;
/** How long a page may take to load and to give its text. */
export const PAGE_TIMEOUT_MS = 20_000;

/**
 * Opens a page in a browser and returns its visible text. The driver is the only part that starts a browser. It must
 * call `allowRequest` for every request the page makes, including redirects, and abort the ones it refuses.
 */
export type BrowserDriver = {
  readText(
    url: string,
    opts: { timeoutMs: number; maxChars: number; allowRequest: (url: string) => boolean },
  ): Promise<string>;
};

export type ReadPageInput = {
  url: string;
  domains: readonly string[];
  level: ApprovalLevel;
  /** Asks the owner on the phone. Resolves true only when the owner approves this page. Asked only at levels that ask for fetches. */
  askPhone: (url: string) => Promise<boolean>;
  driver: BrowserDriver;
};

export type ReadPageResult =
  { ok: true; text: string; truncated: boolean } | { ok: false; reason: string };

/**
 * Opens a page on the bot's allowlist and returns its text. A page off the allowlist is refused before anything opens. At
 * a level that asks for fetches, as web fetch does, the owner must approve the page first.
 */
export async function readPageAsText(input: ReadPageInput): Promise<ReadPageResult> {
  const refused = browseRefusal(input.url, input.domains);
  if (refused) return { ok: false, reason: refused };
  if (needsPhoneApproval(input.level, "fetch")) {
    const approved = await input.askPhone(input.url);
    if (!approved) return { ok: false, reason: "The owner did not approve opening this page." };
  }
  let text: string;
  try {
    text = await input.driver.readText(input.url, {
      timeoutMs: PAGE_TIMEOUT_MS,
      maxChars: PAGE_TEXT_LIMIT,
      allowRequest: (u) => requestAllowed(u, input.domains),
    });
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
  const truncated = text.length > PAGE_TEXT_LIMIT;
  return { ok: true, text: truncated ? text.slice(0, PAGE_TEXT_LIMIT) : text, truncated };
}
