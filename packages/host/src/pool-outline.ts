import { readFile } from "node:fs/promises";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const OUTLINE_RE =
  /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function\*?\s+[A-Za-z0-9_$]+|class\s+[A-Za-z0-9_$]+|interface\s+[A-Za-z0-9_$]+|type\s+[A-Za-z0-9_$]+\s*=|enum\s+[A-Za-z0-9_$]+|def\s+[A-Za-z0-9_]+|fn\s+[A-Za-z0-9_]+|const\s+[A-Za-z0-9_$]+\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z0-9_$]+)\s*=>)/;

/** Return a compact symbol + line-number outline for a file inside the locked repo. */
export async function outlineLockedFile(
  relPath: string,
  root = lockedRepo().path,
): Promise<string> {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return "Rejected: file path must stay inside the locked repo.";
  try {
    const text = await readFile(loc.abs, "utf8");
    const lines = text.split(/\r?\n/);
    const hits: string[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] || "";
      if (OUTLINE_RE.test(line)) {
        hits.push(`L${i + 1}: ${line.trim().slice(0, 110)}`);
        if (hits.length >= 160) break;
      }
    }
    if (!hits.length) return `${loc.clean} (${lines.length} lines): no top-level symbols matched.`;
    return `${loc.clean} (${lines.length} lines, ${hits.length} symbols):\n${hits.join("\n")}`;
  } catch (err) {
    return `Outline failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400);
  }
}
