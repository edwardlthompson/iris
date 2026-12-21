import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Subagent roles (A-039, A-034). A worker's role sets the tools it may use. The explore and plan workers are read-only:
 * the model is not offered a tool that changes files or runs a command, and such a call is refused if the model makes it
 * anyway. Custom roles can also be defined in `<repo>/.iris/agents/*.md` with optional YAML frontmatter.
 */

export const SUBAGENT_ROLES: Readonly<Record<string, { readOnly: boolean; guide: string }>> = {
  explore: {
    readOnly: true,
    guide: "Find and read code. Change nothing, and run no command that changes anything.",
  },
  plan: {
    readOnly: true,
    guide: "Work out a plan from the code. Read and search; change nothing.",
  },
  general: { readOnly: false, guide: "" },
};

export type SubagentRole = {
  label: string;
  readOnly: boolean;
  guide: string;
  allowedTools?: string[];
  model?: string;
  maxTurns?: number;
};

/** Load custom user-defined subagent definitions from `<repo>/.iris/agents/*.md` (A-034). */
export function loadCustomSubagentRoles(repoRoot?: string): Map<string, SubagentRole> {
  const out = new Map<string, SubagentRole>();
  if (!repoRoot) return out;
  const dir = join(resolve(repoRoot), ".iris", "agents");
  if (!existsSync(dir)) return out;
  let files: string[] = [];
  try {
    files = readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort();
  } catch {
    return out;
  }
  for (const file of files) {
    try {
      const raw = readFileSync(join(dir, file), "utf8");
      const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
      const meta = fm?.[1] ?? "";
      const body = (fm?.[2] ?? raw).trim().slice(0, 2400);
      const nameMatch = /^\s*name:\s*(.+)/im.exec(meta);
      const label = (nameMatch?.[1] ?? file.replace(/\.md$/i, ""))
        .trim()
        .replace(/^["']|["']$/g, "")
        .slice(0, 80);
      if (!label) continue;
      const readOnly = /^\s*readOnly:\s*true\b/im.test(meta);
      const modelMatch = /^\s*model:\s*(.+)/im.exec(meta);
      const model = modelMatch?.[1]?.trim().replace(/^["']|["']$/g, "");
      const turnsMatch = /^\s*maxTurns:\s*(\d+)/im.exec(meta);
      const maxTurns = turnsMatch?.[1]
        ? Math.max(1, Math.min(40, Number(turnsMatch[1])))
        : undefined;
      const toolsMatch = /^\s*tools:\s*(.+)/im.exec(meta);
      const allowedTools = toolsMatch?.[1]
        ? toolsMatch[1]
            .replace(/[[\]"']/g, "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
      out.set(label.toLowerCase(), {
        label,
        readOnly,
        guide: body,
        ...(allowedTools?.length ? { allowedTools } : {}),
        ...(model ? { model } : {}),
        ...(maxTurns ? { maxTurns } : {}),
      });
    } catch {
      /* skip malformed agent definition */
    }
  }
  return out;
}

/** The role a worker runs with. Checks built-in roles, then `<repo>/.iris/agents/*.md`, else treats text as a label. */
export function resolveSubagentRole(
  role: string | undefined,
  index: number,
  repoRoot?: string,
): SubagentRole {
  const raw = String(role ?? "").trim();
  const key = raw.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(SUBAGENT_ROLES, key)) {
    const spec = SUBAGENT_ROLES[key] ?? { readOnly: false, guide: "" };
    return { label: key, readOnly: spec.readOnly, guide: spec.guide };
  }
  if (key && repoRoot) {
    const custom = loadCustomSubagentRoles(repoRoot).get(key);
    if (custom) return custom;
  }
  return { label: raw.slice(0, 80) || `Worker ${index + 1}`, readOnly: false, guide: "" };
}
