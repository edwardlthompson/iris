import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSlashCall, slashPrompt, needsApproval, type SlashCall } from "./slash-commands.js";

/** The command files a repo keeps in `.claude/commands`, by command name. Empty when it keeps none. */
export function repoCommandFiles(repoPath: string): Map<string, string> {
  const dir = join(repoPath, ".claude", "commands");
  const files = new Map<string, string>();
  if (!existsSync(dir)) return files;
  for (const file of readdirSync(dir)) {
    if (file.endsWith(".md")) files.set(file.slice(0, -3), readFileSync(join(dir, file), "utf8"));
  }
  return files;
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
