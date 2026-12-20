/**
 * Slash commands from a repo's own command files (Sprint 28, row 32). A prompt that starts with `/name` is expanded
 * to that command's text, with `$ARGUMENTS` replaced by the user's words, and the expanded text goes to whichever
 * leg runs the turn. Commands that write files outside the reply, push, or send code to a second tool wait for the
 * phone's Allow first.
 */

/** Commands that write files outside the reply, push, run a second model, or send code to a third party. */
const APPROVAL_COMMANDS = new Set([
  "ship",
  "push",
  "prerelease",
  "upgrade",
  "cleanup",
  "restore",
  "compact",
  "resume",
  "best-of-n",
  "codex-review",
]);

/** `/name` at the start of a prompt, then the user's words. */
const SLASH_CALL = /^\/([a-z0-9][a-z0-9-]*)(?:\s+([\s\S]*))?$/i;

export interface SlashCall {
  name: string;
  args: string;
}

/** The command a prompt names, when it starts with `/name`. Null for any other prompt. */
export function parseSlashCall(text: string): SlashCall | null {
  const match = SLASH_CALL.exec(text.trim());
  if (!match) return null;
  return { name: (match[1] ?? "").toLowerCase(), args: (match[2] ?? "").trim() };
}

/** The file's text without its leading YAML front matter, which the command menu reads and the model does not. */
export function stripFrontMatter(text: string): string {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

/** The command's text for the leg. `$ARGUMENTS` takes the user's words; a command without it gets them after. */
export function expandCommand(file: string, args: string): string {
  const body = stripFrontMatter(file).trim();
  if (body.includes("$ARGUMENTS")) return body.split("$ARGUMENTS").join(args).trim();
  return args ? `${body}\n\nExtra instructions from the user: ${args}` : body;
}

/** The call and its expanded text, when the prompt names a command the repo has. Null otherwise. */
export function slashPrompt(
  text: string,
  commands: ReadonlyMap<string, string>,
): { call: SlashCall; text: string } | null {
  const call = parseSlashCall(text);
  if (!call) return null;
  const file = commands.get(call.name);
  if (file === undefined) return null;
  return { call, text: expandCommand(file, call.args) };
}

/** Whether a call waits for the phone's Allow. `update-deps` waits only when it is asked to apply its updates. */
export function needsApproval(call: SlashCall): boolean {
  if (APPROVAL_COMMANDS.has(call.name)) return true;
  return call.name === "update-deps" && /(^|\s)--apply(\s|$)/.test(call.args);
}

/** The description a command file gives in its front matter, or its first summary line when none is set. */
export function commandDescription(file: string): string {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(file)?.[1] ?? "";
  const line = /^description:[ \t]*(.*)$/m.exec(front);
  if (line) return (line[1] ?? "").trim().replace(/^(["'])([\s\S]*)\1$/, "$2");

  const body = stripFrontMatter(file);
  for (const raw of body.split(/\r?\n/)) {
    const t = raw.trim();
    if (!t || t.startsWith("#") || t.startsWith(">") || t.startsWith("```") || t === "---")
      continue;
    const clean = t
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_`]/g, "")
      .replace(/^\d+\.\s+/, "")
      .replace(/^[-*]\s+/, "")
      .trim();
    if (clean) return clean.length > 140 ? `${clean.slice(0, 137)}...` : clean;
  }
  return "";
}

/** Every command the repo has, by name, with its description: what the phone's preview and glossary show. */
export function commandList(
  commands: ReadonlyMap<string, string>,
): { name: string; description: string }[] {
  return [...commands]
    .map(([name, file]) => ({ name, description: commandDescription(file) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
