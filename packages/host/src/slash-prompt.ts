import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSlashCall, slashPrompt, needsApproval, type SlashCall } from "./slash-commands.js";

/** The command files a repo keeps in `.claude/commands`, by command name. Empty when it keeps none. */
export function repoCommandFiles(repoPath: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const dir of [
    join(repoPath, ".cursor", "commands"),
    join(repoPath, ".claude", "commands"),
  ]) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (file.endsWith(".md")) files.set(file.slice(0, -3), readFileSync(join(dir, file), "utf8"));
    }
  }
  return files;
}

/**
 * A prompt that names a skill by its slash name (A-073): `/release-notes v2` asks Iris to load that SKILL.md and follow
 * it for the rest of the text. Returns null when the name is not one of the skills.
 */
export function skillSlashPrompt(
  text: string,
  skills: ReadonlyArray<{ name: string }>,
): string | null {
  const m = /^\/([a-z0-9][a-z0-9-]*)(?:\s+([\s\S]*))?$/i.exec(String(text ?? "").trim());
  if (!m) return null;
  const wanted = (m[1] ?? "").toLowerCase();
  const skill = skills.find((s) => s.name.toLowerCase() === wanted);
  if (!skill) return null;
  const task = (m[2] ?? "").trim();
  return `Use the skill "${skill.name}": read its SKILL.md with load_skill, then follow it${task ? ` for this task: ${task}` : "."}`;
}

export type SlashResolution =
  | { kind: "plain" }
  | { kind: "run"; name: string; text: string }
  | { kind: "declined"; name: string };

/**
 * What a prompt becomes before it is routed. The command files are read only for a prompt that names a command.
 * A command that needs approval waits for `allow`, and is declined unless the phone said yes.
 */
export async function resolveSlashPrompt(
  text: string,
  load: () => ReadonlyMap<string, string>,
  allow: (call: SlashCall) => Promise<boolean>,
): Promise<SlashResolution> {
  if (!parseSlashCall(text)) return { kind: "plain" };
  const hit = slashPrompt(text, load());
  if (!hit) return { kind: "plain" };
  if (needsApproval(hit.call) && !(await allow(hit.call))) {
    return { kind: "declined", name: hit.call.name };
  }
  return { kind: "run", name: hit.call.name, text: hit.text };
}
