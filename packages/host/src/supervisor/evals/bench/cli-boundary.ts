import { claudeCliStatus } from "@iris/adapter-claude";
import { probeCodexStatus } from "../../../codex-leg.js";
import { cliStatusReader } from "../../../cli-leg-shared.js";

export interface CliBoundaryRow {
  leg: string;
  installed: boolean;
  version: string | null;
  detail: string;
}

/** Fast non-destructive boundary probe across all CLI legs Iris integrates with. */
export async function probeAllCliBoundaries(): Promise<CliBoundaryRow[]> {
  const [claude, codex, catalog] = await Promise.all([
    claudeCliStatus().catch(() => ({ installed: false, loggedIn: false })),
    probeCodexStatus().catch(() => ({
      installed: false,
      version: null,
      provider: null,
      defaultModel: "",
    })),
    cliStatusReader().catch(() => ({ tools: [] })),
  ]);
  const rows: CliBoundaryRow[] = [
    {
      leg: "claude",
      installed: claude.installed,
      version: claude.loggedIn ? "logged-in" : "installed-not-logged-in",
      detail: `loggedIn=${claude.loggedIn}`,
    },
    {
      leg: "codex",
      installed: codex.installed,
      version: codex.version,
      detail: `provider=${codex.provider ?? "none"} default=${codex.defaultModel}`,
    },
  ];
  for (const t of catalog.tools) {
    rows.push({
      leg: t.id,
      installed: t.installed,
      version: t.version,
      detail: t.warning ?? (t.path ? `path=${t.path}` : "missing"),
    });
  }
  return rows;
}
