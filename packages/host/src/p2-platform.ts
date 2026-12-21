import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface BotTemplate {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  cron?: string;
}

export const BOT_TEMPLATES: BotTemplate[] = [
  {
    id: "sec-audit",
    name: "Security Auditor",
    role: "repo",
    systemPrompt:
      "Audit recent commits and dependencies for secrets, injection, and auth bypasses.",
  },
  {
    id: "pr-reviewer",
    name: "PR Reviewer",
    role: "repo",
    systemPrompt: "Review git diff strictly for bugs, missing tests, and type safety regressions.",
  },
  {
    id: "news-digest",
    name: "Morning News Brief",
    role: "chat",
    systemPrompt: "Summarize top engineering, AI, and market headlines concisely with sources.",
    cron: "0 8 * * *",
  },
  {
    id: "deep-research",
    name: "Deep Research Analyst",
    role: "chat",
    systemPrompt:
      "Break complex questions into 3 sub-queries, synthesize findings, and cite every claim.",
  },
];

/** Build structured sub-queries for multi-minute Deep Research mode. */
export function buildDeepResearchPlan(topic: string): string[] {
  const clean = String(topic || "").trim();
  if (!clean) return [];
  return [
    `Background & core architecture of: ${clean}`,
    `Compare leading alternatives, benchmarks, and edge cases for: ${clean}`,
    `Verify recent updates, failure modes, and actionable recommendations for: ${clean}`,
  ];
}

/** Export local audit/cost ledger entries as CSV or JSON (reads cost-ledger.jsonl with legacy .json fallback). */
export function exportAuditLog(format: "csv" | "json"): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  const jsonlFile = join(dir, "cost-ledger.jsonl");
  const legacyFile = join(dir, "cost-ledger.json");
  let entries: Array<Record<string, unknown>> = [];
  if (existsSync(jsonlFile)) {
    try {
      entries = readFileSync(jsonlFile, "utf8")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
    } catch {
      entries = [];
    }
  } else if (existsSync(legacyFile)) {
    try {
      const parsed = JSON.parse(readFileSync(legacyFile, "utf8")) as unknown;
      entries = Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
    } catch {
      entries = [];
    }
  }
  if (format === "json") return JSON.stringify(entries, null, 2);
  const header = "ts,model,costUsd,totalTokens,source";
  const rows = entries.map((e) =>
    [e.ts ?? "", e.model ?? "", e.costUsd ?? 0, e.totalTokens ?? 0, e.source ?? e.chatId ?? ""]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(","),
  );
  return [header, ...rows].join("\n");
}

/** Package or list `.iris-plugin` manifests under `~/.iris/plugins/`. */
export function packageIrisPlugin(name: string, files: Record<string, string>): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "plugins");
  mkdirSync(dir, { recursive: true });
  const safe = name.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase() || "plugin";
  const out = join(dir, `${safe}.iris-plugin.json`);
  writeFileSync(out, JSON.stringify({ name: safe, version: "1.0.0", files }, null, 2), "utf8");
  return out;
}

export function listIrisPlugins(): string[] {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "plugins");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".iris-plugin.json"));
}

export type IrisPluginInfo = { name: string; file: string; version: string; enabled: boolean };

export function listPluginStates(): IrisPluginInfo[] {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "plugins");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".iris-plugin.json"))
    .map((f) => {
      try {
        const raw = JSON.parse(readFileSync(join(dir, f), "utf8"));
        return {
          name: String(raw?.name || f.replace(/\.iris-plugin\.json$/, "")),
          file: f,
          version: String(raw?.version || "1.0.0"),
          enabled: raw?.enabled !== false,
        };
      } catch {
        return {
          name: f.replace(/\.iris-plugin\.json$/, ""),
          file: f,
          version: "1.0.0",
          enabled: true,
        };
      }
    });
}

export function toggleIrisPlugin(name: string, enabled: boolean): IrisPluginInfo[] {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "plugins");
  if (!existsSync(dir)) return [];
  const safe = name.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
  const file = join(dir, `${safe}.iris-plugin.json`);
  if (existsSync(file)) {
    try {
      const raw = JSON.parse(readFileSync(file, "utf8"));
      raw.enabled = enabled;
      writeFileSync(file, JSON.stringify(raw, null, 2), "utf8");
    } catch {
      /* ignore */
    }
  }
  return listPluginStates();
}
