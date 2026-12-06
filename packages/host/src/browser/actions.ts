import { needsPhoneApproval, type ApprovalLevel } from "../approval-ladder.js";
import { browseRefusal } from "./allowlist.js";
import { PAGE_TEXT_LIMIT } from "./read.js";

/** What a bot does on an open page. A read changes nothing. A click or a typed value is an act. */
export type PageAction =
  | { op: "read" }
  | { op: "click"; selector: string }
  | { op: "type"; selector: string; text: string };

/** One page open in a browser for a bot's run. The Playwright session implements it, and the tests fake it. */
export type PageSession = {
  /** The address the page is on now. */
  currentUrl(): string;
  /** Does the action, then returns the page's visible text. */
  perform(action: PageAction): Promise<string>;
  /** True for a password field. The model never types into one. */
  isSecret(selector: string): Promise<boolean>;
  close(): Promise<void>;
};

export type ActionInput = {
  action: PageAction;
  domains: readonly string[];
  level: ApprovalLevel;
  /** Asks the owner on the phone about one action. Resolves true only when the owner approves it. */
  askPhone: (summary: string) => Promise<boolean>;
  session: PageSession;
};

export type ActionResult =
  { ok: true; text: string; truncated: boolean } | { ok: false; reason: string };

/** A read changes nothing. A click or a typed value changes the page, so it is an act. */
export function actionClass(action: PageAction): "read" | "act" {
  return action.op === "read" ? "read" : "act";
}

/**
 * The approval-ladder kind of an action. A read is "read", which only Ultra asks about. An act is "other", which Auto,
 * Ask and Ultra ask about.
 */
function approvalKind(action: PageAction): "read" | "other" {
  return actionClass(action) === "read" ? "read" : "other";
}

/**
 * Runs one action on an open page. The page must still be on the allowlist, and the selector must be set. Each action then
 * goes through the approval ladder: a read asks only at Ultra, and an act (a click or a typed value) asks at Auto, Ask and
 * Ultra. The owner must approve before the action runs. Typing into a password field is refused before any approval.
 */
export async function runPageAction(input: ActionInput): Promise<ActionResult> {
  const { action, session } = input;
  const refused = browseRefusal(session.currentUrl(), input.domains);
  if (refused) return { ok: false, reason: refused };
  if (action.op !== "read" && !action.selector.trim()) {
    return { ok: false, reason: "The action needs a selector." };
  }
  if (action.op === "type") {
    let secret: boolean;
    try {
      secret = await session.isSecret(action.selector);
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
    if (secret) return { ok: false, reason: "Typing into a password field is not allowed yet." };
  }
  if (needsPhoneApproval(input.level, approvalKind(action))) {
    const approved = await input.askPhone(summarize(action));
    if (!approved) return { ok: false, reason: "The owner did not approve this action." };
  }
  let text: string;
  try {
    text = await session.perform(action);
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
  const truncated = text.length > PAGE_TEXT_LIMIT;
  return { ok: true, text: truncated ? text.slice(0, PAGE_TEXT_LIMIT) : text, truncated };
}

/** What the owner is asked. A typed value is left out, so the text a bot types never reaches the phone. */
function summarize(action: PageAction): string {
  if (action.op === "click") return `Click ${action.selector}`;
  if (action.op === "type") return `Type into ${action.selector}`;
  return "Read the page";
}
