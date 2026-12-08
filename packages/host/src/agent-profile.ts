import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** Read SOUL.md (persona/rules) and USER.md (owner context) from ~/.iris or repo root. */
export function readAgentProfiles(opts: {
  repoRoot?: string;
  botId?: string;
  irisHome?: string;
}): string {
  const home = opts.irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const candidates = [
    { label: "User Profile (USER.md)", path: join(home, "USER.md") },
    { label: "Agent Persona (SOUL.md)", path: join(home, "SOUL.md") },
  ];
  if (opts.botId) {
    candidates.push({
      label: "Bot Persona (SOUL.md)",
      path: join(home, "bot-files", opts.botId, "SOUL.md"),
    });
  }
  if (opts.repoRoot) {
    candidates.push({
      label: "Repo Persona (SOUL.md)",
      path: join(resolve(opts.repoRoot), "SOUL.md"),
    });
  }

  const sections: string[] = [];
  for (const c of candidates) {
    if (!existsSync(c.path)) continue;
    try {
      const content = readFileSync(c.path, "utf8").trim().slice(0, 1500);
      if (content) sections.push(`${c.label}:\n${content}`);
    } catch {
      /* ignore */
    }
  }
  return sections.join("\n\n");
}
