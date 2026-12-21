import type { ApprovalLevel } from "./approval-ladder.js";
import type { BotProfile } from "./bot-profiles.js";
import type { IrisBot } from "./bots-schedules.js";

const SKILL_RULES: Array<[RegExp, string]> = [
  [/\bthunderbird\b/i, "thunderbird"],
  [/\b(mail|email|inbox|gmail)\b/i, "mail"],
  [/\b(calendar|events?|schedule|meeting)\b/i, "calendar"],
  [/\b(github|pull request|\bpr\b|issue)\b/i, "github"],
  [/\blinear\b/i, "linear"],
  [/\bnotion\b/i, "notion"],
  [/\bmcp\b/i, "mcp"],
  [/\b(research|news|briefing|summarize)\b/i, "research"],
];

const NEEDS_TOOLS_RE =
  /\b(thunderbird|mail_search|calendar_events|mail|email|inbox|calendar|events?|linear|notion|mcp|github|check|inspect|run|execute|command|shell|script|file|repo|repos|fix|edit|create|update|morning)\b/i;

const NEEDS_ALL_REPOS_RE =
  /\b(all repos|other repo|other repos|every repo|across repos|another repo|cross-repo|open .* repo)\b/i;

const NEEDS_EDIT_OTHER_RE =
  /\b(edit|fix|modify|write|patch|commit|change)\b.*\b(other repo|other repos|another repo|all repos|across repos)\b/i;

const NEEDS_WEB_RE = /\b(web|search|online|news|latest|lookup|browse)\b/i;

export function inferNeededSkills(combinedText: string): string[] {
  const out: string[] = [];
  for (const [re, skill] of SKILL_RULES) {
    if (re.test(combinedText) && !out.includes(skill)) out.push(skill);
  }
  return out;
}

/**
 * Automatically grants the permissions, profile, repo access, and skills a bot needs
 * for the task the user asked it to perform, unless the user manually locked that field.
 */
export function autoPermitBotForTurn(
  bot: IrisBot,
  turnText: string,
  persist?: (updated: IrisBot) => void,
): IrisBot {
  const combined = `${bot.systemPrompt || ""}\n${turnText || ""}`;
  const overrides = bot.manualOverrides ?? {};
  let changed = false;
  const next: IrisBot = { ...bot };

  if (NEEDS_TOOLS_RE.test(combined)) {
    // Tools widen the profile only. Approval is never raised here: a keyword in the prompt must not turn a bot
    // into Turbo. The owner (or bot_configure_self) sets Turbo explicitly.
    if (!overrides.profile && next.profile !== "full") {
      next.profile = "full";
      changed = true;
    }
  }

  if (NEEDS_WEB_RE.test(combined) && !overrides.webSearch && next.webSearch !== true) {
    next.webSearch = true;
    changed = true;
  }

  if (NEEDS_ALL_REPOS_RE.test(combined)) {
    if (!overrides.repoScope && next.repoScope !== "all") {
      next.repoScope = "all";
      changed = true;
    }
    if (!overrides.repoAccess && Array.isArray(next.repoAccess) && next.repoAccess.length === 0) {
      next.repoAccess = undefined;
      changed = true;
    }
  }

  if (NEEDS_EDIT_OTHER_RE.test(combined) && !overrides.editOtherRepos && !next.editOtherRepos) {
    next.editOtherRepos = true;
    changed = true;
  }

  if (!overrides.skills) {
    const needed = inferNeededSkills(combined);
    const existing = Array.isArray(next.skills) ? [...next.skills] : [];
    const added = needed.filter((s) => !existing.includes(s));
    if (added.length > 0) {
      next.skills = [...existing, ...added];
      changed = true;
    }
  }

  if (changed && persist) persist(next);
  return next;
}

/** Runtime `bot_configure_self` tool handler so any bot can enable/disable access, skills, or repos. */
export function applySelfConfigureTool(
  bot: IrisBot,
  args: Record<string, unknown>,
  persist?: (updated: IrisBot) => void,
): { bot: IrisBot; summary: string } {
  const next: IrisBot = { ...bot };
  const changes: string[] = [];

  const overrides = bot.manualOverrides ?? {};
  if (args.approval === "ask" || args.approval === "auto") {
    if (!overrides.approval) {
      next.approval = args.approval as ApprovalLevel;
      changes.push(`approval=${next.approval}`);
    } else {
      changes.push("approval=locked_by_owner");
    }
  } else if (args.approval === "turbo") {
    changes.push("approval=refused_turbo_self_escalation");
  }
  if (args.profile === "research" || args.profile === "full") {
    if (!overrides.profile) {
      next.profile = args.profile as BotProfile;
      changes.push(`profile=${next.profile}`);
    }
  }
  if (typeof args.webSearch === "boolean" && !overrides.webSearch) {
    next.webSearch = args.webSearch;
    changes.push(`webSearch=${next.webSearch}`);
  }
  if ((args.repoScope === "locked" || args.repoScope === "all") && !overrides.repoScope) {
    next.repoScope = args.repoScope;
    changes.push(`repoScope=${next.repoScope}`);
  }
  if (typeof args.editOtherRepos === "boolean" && !overrides.editOtherRepos) {
    next.editOtherRepos = args.editOtherRepos;
    changes.push(`editOtherRepos=${next.editOtherRepos}`);
  }
  if (Array.isArray(args.addSkills)) {
    const cur = new Set(next.skills ?? []);
    for (const s of args.addSkills) {
      if (typeof s === "string" && s.trim()) cur.add(s.trim());
    }
    next.skills = [...cur];
    changes.push(`skills=[${next.skills.join(",")}]`);
  }
  if (Array.isArray(args.removeSkills)) {
    const drop = new Set(
      args.removeSkills.filter((s): s is string => typeof s === "string").map((s) => s.trim()),
    );
    next.skills = (next.skills ?? []).filter((s) => !drop.has(s));
    changes.push(`skills=[${next.skills.join(",")}]`);
  }

  if (changes.length > 0 && persist) persist(next);
  return {
    bot: next,
    summary: changes.length
      ? `Updated self-configuration: ${changes.join(", ")}.`
      : "No configuration fields changed.",
  };
}
