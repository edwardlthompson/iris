import { POOL_TOOLS } from "./pool-tools.js";

export type ToolSearchHit = {
  name: string;
  description: string;
  score: number;
};

/** Deferred tool discovery (`ToolSearch`, A-054): ranks available tool schemas by query tokens. */
export function searchAvailableTools(
  query: string,
  extraTools: ReadonlyArray<{ function: { name: string; description?: string } }> = [],
  limit = 10,
): ToolSearchHit[] {
  const tokens = String(query || "")
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2);
  const all = [...POOL_TOOLS, ...extraTools];
  const seen = new Set<string>();
  const hits: ToolSearchHit[] = [];
  for (const t of all) {
    const name = t.function.name;
    if (seen.has(name)) continue;
    seen.add(name);
    const desc = String(t.function.description || "");
    const hayName = name.toLowerCase();
    const hayDesc = desc.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (hayName === tok) score += 10;
      else if (hayName.includes(tok)) score += 5;
      if (hayDesc.includes(tok)) score += 2;
    }
    if (!tokens.length || score > 0) {
      hits.push({ name, description: desc.slice(0, 140), score });
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit);
}
