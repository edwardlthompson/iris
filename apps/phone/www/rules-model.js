/**
 * The Repo rules sheet's pure logic: which two files it edits, the messages it sends, and the words it shows.
 * No DOM here, so the phone's tests can run it. The host checks the text again before it writes anything.
 */

export const RULE_FILES = [
  {
    key: "permissions",
    label: "Permissions",
    path: ".iris/permissions.json",
    hint:
      'Rules for the edit tools and MCP calls: "write_file:secret/" refuses writes under secret/, "mcp_call:docs." lets ' +
      "the docs server run without asking. A deny beats an allow. Commands: allow and deny text, as before. Network: " +
      'host names a command may reach, such as "api.github.com" or "*.npmjs.org". Leave a list empty to turn it off.',
  },
  {
    key: "hooks",
    label: "Hooks",
    path: ".iris/hooks.json",
    hint:
      "Shell commands that run before (PreToolUse) and after (PostToolUse) each edit and MCP call, when a prompt is sent (UserPromptSubmit), and when a turn stops (Stop). " +
      "A PreToolUse or UserPromptSubmit command that fails stops the step. Up to four commands per event.",
  },
];

/** The rule file for a key the sheet sends, or null for any other key. */
export function ruleFile(key) {
  return RULE_FILES.find((f) => f.key === key) ?? null;
}

export function rulesRequestMessage(key) {
  return ruleFile(key) ? { type: "repo_rules_get", file: key } : null;
}

export function rulesSaveMessage(key, text) {
  return ruleFile(key) ? { type: "repo_rules_save", file: key, text: String(text ?? "") } : null;
}

/** A quick check the sheet makes before it sends. The host checks the rules fully. Returns the problem, or null. */
export function quickRulesProblem(text) {
  const raw = String(text ?? "");
  if (!raw.trim()) return "The rules are empty. Enter one JSON object, such as {}.";
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "The text is not valid JSON.";
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return "The rules must be one JSON object.";
  }
  return null;
}

/** The line the sheet shows after a save reply. A refusal shows the host's reason. */
export function savedLine(msg) {
  if (!msg || msg.ok !== true) return `Not saved: ${msg?.error || "the host refused the rules."}`;
  return `Saved ${msg.path}. The rules apply from the next step.`;
}
