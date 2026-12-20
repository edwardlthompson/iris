/**
 * Pure JEV upstream markdown/llms.txt parser & capability differ (#109).
 * Enforces strict identifier validation (`^[a-z0-9][a-z0-9./_-]{1,63}$`) against
 * untrusted upstream prose so prompt-injection or malformed tokens never enter
 * `jev-capabilities.json` or `docs/NEWS_INBOX.md`.
 */

import { createHash } from "node:crypto";

export const SAFE_ID_RE = /^[a-z0-9][a-z0-9./_-]{1,63}$/;
export const SAFE_QTYPE_RE = /^[a-z][a-z0-9_]{1,23}$/;
const SEMVER_MODEL_RE = /\b(jev-\d+\.\d+\.\d+)\b/g;
const SLASH_MODEL_RE = /`([a-z0-9_-]+\/[a-z0-9._-]+)`/g;
const QTYPE_CANDIDATE_RE = /["'`](choice|score|noul|box|rank|span|grid|bool)[`'"]/g;

const sha256Short = (t) => createHash("sha256").update(String(t || ""), "utf8").digest("hex").slice(0, 16);

function cmpSemver(a, b) {
  const pa = String(a).replace(/^jev-/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b).replace(/^jev-/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

export function isValidCapabilityId(raw) {
  const s = String(raw || "").trim();
  return SAFE_ID_RE.test(s) && !s.includes("..") && !s.startsWith("/") && !s.endsWith("/");
}

export function parseJevUpstreamDocs({
  llmsTxt = "",
  modelsMd = "",
  apiMd = "",
  mcpMd = "",
  changelogMd = "",
  previousSnapshot,
  nowIso = new Date().toISOString(),
}) {
  const combined = [llmsTxt, modelsMd, apiMd, changelogMd].join("\n");
  if (!combined.trim()) return { ok: false, reason: "empty_upstream_docs", snapshot: previousSnapshot };

  const prevModels = new Map((previousSnapshot?.models || []).map((m) => [m.id, m]));
  const discoveredIds = new Set();
  for (const m of combined.matchAll(SEMVER_MODEL_RE)) if (isValidCapabilityId(m[1])) discoveredIds.add(m[1]);
  for (const m of modelsMd.matchAll(SLASH_MODEL_RE)) if (isValidCapabilityId(m[1])) discoveredIds.add(m[1]);
  if (discoveredIds.size === 0) return { ok: false, reason: "no_valid_models_parsed", snapshot: previousSnapshot };

  const models = [];
  for (const id of [...discoveredIds].sort()) {
    const prev = prevModels.get(id);
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const lineHit = combined.split(/\r?\n/).find((l) => new RegExp(`\\b${escaped}\\b`).test(l)) || "";
    const isFree = prev ? prev.tier === "free" : /\bfree\b|\$0(?:\.00)?\b/i.test(lineHit);
    const multimodal = prev ? Boolean(prev.multimodal) : /\b(?:multimodal|vision|image|box)\b/i.test(lineHit) || id.startsWith("jev-");
    models.push({
      id,
      tier: prev?.tier ?? (isFree ? "free" : "paid"),
      multimodal,
      inputUsdPer1M: prev?.inputUsdPer1M ?? (isFree ? 0 : 0.04),
      outputUsdPer1M: prev?.outputUsdPer1M ?? 0,
    });
  }
  for (const old of previousSnapshot?.models || []) {
    if (isValidCapabilityId(old.id) && !models.some((m) => m.id === old.id)) models.push(old);
  }

  const jevFree = models.filter((m) => m.id.startsWith("jev-") && m.tier === "free").map((m) => m.id).sort(cmpSemver);
  const jevPaid = models.filter((m) => m.id.startsWith("jev-") && m.tier === "paid").map((m) => m.id).sort(cmpSemver);
  const freeDefaultModel = jevFree.at(-1) || previousSnapshot?.freeDefaultModel || "jev-1.14.0";
  const paidDefaultModel = jevPaid.at(-1) || previousSnapshot?.paidDefaultModel || "jev-1.16.0";

  const qTypes = new Set(previousSnapshot?.questionTypes || ["choice", "score", "noul", "box"]);
  for (const qm of `${apiMd}\n${llmsTxt}`.matchAll(QTYPE_CANDIDATE_RE)) {
    if (SAFE_QTYPE_RE.test(qm[1])) qTypes.add(qm[1]);
  }

  const maxQ = /max(?:imum)?\s+(\d{1,3})\s+questions/i.exec(apiMd);
  const maxC = /max(?:imum)?\s+(\d{1,3})\s+choices/i.exec(apiMd);
  const rpm = /(\d{2,4})\s*(?:requests?\s+per\s+minute|rpm)/i.exec(apiMd);
  const mcpMatch = /`(@?[a-z0-9._/-]*jev[a-z0-9._/-]*)`(?:[^\n]{0,40}?v?(\d+\.\d+\.\d+))?/i.exec(mcpMd);
  const mcpPkg = mcpMatch?.[1] && isValidCapabilityId(mcpMatch[1].replace(/^@/, "")) ? mcpMatch[1] : (previousSnapshot?.mcp?.package ?? null);
  const mcpVer = mcpMatch?.[2] && /^\d+\.\d+\.\d+$/.test(mcpMatch[2]) ? mcpMatch[2] : (previousSnapshot?.mcp?.version ?? null);

  return {
    ok: true,
    snapshot: {
      savedAt: nowIso,
      endpoint: previousSnapshot?.endpoint || "https://jevmodel.org/v1/systemone",
      freeDefaultModel,
      paidDefaultModel,
      latestChangelogVersion: paidDefaultModel.replace(/^jev-/, ""),
      models,
      aliases: { ...(previousSnapshot?.aliases || {}), "jev-latest": paidDefaultModel, "jev-preview": paidDefaultModel, "jev-free": freeDefaultModel },
      questionTypes: [...qTypes],
      limits: {
        maxQuestions: maxQ ? Number.parseInt(maxQ[1], 10) : (previousSnapshot?.limits?.maxQuestions ?? 8),
        maxChoices: maxC ? Number.parseInt(maxC[1], 10) : (previousSnapshot?.limits?.maxChoices ?? 20),
        maxContextTokens: previousSnapshot?.limits?.maxContextTokens ?? 262144,
        rpm: rpm ? Number.parseInt(rpm[1], 10) : (previousSnapshot?.limits?.rpm ?? 60),
      },
      headers: previousSnapshot?.headers || ["X-Tokens-Remaining", "X-Tokens-Limit", "x-jev-model-pinned", "Idempotency-Key"],
      mcp: { package: mcpPkg, version: mcpVer },
      sourceHashes: { "llms.txt": sha256Short(llmsTxt), "models.md": sha256Short(modelsMd), "api.md": sha256Short(apiMd), "mcp.md": sha256Short(mcpMd), changelog: sha256Short(changelogMd) },
    },
  };
}

export function diffJevCapabilities(prev, next) {
  const diffs = [];
  if (!prev || !next) return diffs;
  const prevIds = new Set((prev.models || []).map((m) => m.id));
  for (const m of next.models || []) if (!prevIds.has(m.id)) diffs.push(`New JEV SystemOne model available: \`${m.id}\` (${m.tier})`);
  if (prev.paidDefaultModel !== next.paidDefaultModel) diffs.push(`Paid default model advanced: \`${prev.paidDefaultModel}\` -> \`${next.paidDefaultModel}\``);
  if (prev.freeDefaultModel !== next.freeDefaultModel) diffs.push(`Free default model advanced: \`${prev.freeDefaultModel}\` -> \`${next.freeDefaultModel}\``);
  const prevQ = new Set(prev.questionTypes || []);
  for (const qt of next.questionTypes || []) if (!prevQ.has(qt)) diffs.push(`New SystemOne question type supported: \`${qt}\``);
  if (JSON.stringify(prev.limits) !== JSON.stringify(next.limits)) diffs.push(`SystemOne API limits updated: \`${JSON.stringify(next.limits)}\``);
  if (prev.mcp?.package !== next.mcp?.package || prev.mcp?.version !== next.mcp?.version) diffs.push(`JEV MCP server updated: \`${next.mcp?.package || "none"}@${next.mcp?.version || "latest"}\``);
  return diffs;
}

export function formatNewsInboxEntry(diffs, dateStr) {
  if (!Array.isArray(diffs) || diffs.length === 0) return "";
  const news = diffs.map((d) => `- ${d} [source](https://jevmodel.org/changelog)`).join("\n");
  const tasks = diffs.map((d) => `- [ ] Review JEV upstream change (${d.replace(/`/g, "")}) and wire into SystemOneClient if beneficial. Label: \`[AGENT][LOCAL]\` · Priority: P2 · https://jevmodel.org/models.md`).join("\n");
  return `\n## ${dateStr} (JEV Upstream Sync)\n\n**News and updates**\n\n${news}\n\n**Tasks for the planning agent**\n\n${tasks}\n`;
}
