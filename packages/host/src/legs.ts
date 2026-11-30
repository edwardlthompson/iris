import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  processNameProbe,
  probeCursorLeg,
  candidacyFlags,
  grokCreditInventory,
  pickForPreset,
  scrapeCursorUsageChip,
  stubUsage,
  type CreditProbe,
} from "@iris/adapter-cursor";
import {
  claudeCliStatus,
  claudeOauthUsage,
  hasClaudeCredentials,
  type ClaudeUsageSnapshot,
} from "@iris/adapter-claude";
import { readAntigravityActiveModel, scrapeAntigravityUsage } from "@iris/adapter-antigravity";
import { readCursorQuota, readGrokQuota, type UsageResult } from "@iris/usage";
import { antigravityGroups } from "./antigravity-meters.js";
import { readAntigravityQuota, type AgQuotaResult } from "./antigravity-quota.js";
import { applyCliMeters } from "./cli-meters.js";
import { cliLegReadiness } from "./cli-leg-shared.js";
import { ladderInventory, ladderLabel } from "./model-ladder.js";
import { creditHolds } from "./credit-memory.js";
import { applyUsageHolds, familyOf } from "./quota-holds.js";
import { readActionsMinutes } from "./actions-minutes.js";
import { pickBestAvailable } from "@iris/router";

const execFileAsync = promisify(execFile);

/** All product legs — connected ones get green dots; others open Add wizard. */
export const LEG_CATALOG = [
  {
    id: "cursor",
    label: "Cursor",
    setup: "Install the Cursor CLI and sign in. Setup sheet does both for you.",
  },
  {
    id: "claude",
    label: "Claude Code",
    setup:
      "Install the Claude Code CLI and sign in with your claude.ai plan. Free plan uses cloud models only.",
  },
  {
    id: "antigravity",
    label: "Antigravity",
    setup: "Install the Antigravity CLI and sign in. Setup sheet does both for you.",
  },
  {
    id: "grok",
    label: "Grok Build",
    setup: "Install Grok Build and sign in. Setup sheet does both for you.",
  },
  { id: "codex", label: "Codex", setup: "Configure OpenAI Codex credentials on the host." },
] as { id: string; label: string; setup: string }[];

export async function listProcessNames(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync("tasklist", ["/FO", "CSV", "/NH"], {
      windowsHide: true,
      encoding: "utf8",
    });
    return stdout
      .split(/\r?\n/)
      .map((line) => {
        const m = line.match(/^"([^"]+)"/);
        return m?.[1] ?? "";
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function cursorCredits(): CreditProbe {
  // Equal ranks so status.model stays the balanced default, not xhigh by score.
  const models = grokCreditInventory(1).map((m) => ({
    id: m.id,
    remainingPct: m.remainingPct,
    rank: 1,
  }));
  const best = pickForPreset("balanced");
  return {
    snapshot: () => ({
      remainingPct: 1,
      bestModel: best.id,
      models,
    }),
  };
}

async function antigravityReachable(): Promise<boolean> {
  try {
    const res = await fetch("http://127.0.0.1:9000/json/version", {
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

let usageCache: {
  at: number;
  live: Awaited<ReturnType<typeof scrapeCursorUsageChip>>;
  anti: Awaited<ReturnType<typeof scrapeAntigravityUsage>>;
  agy: AgQuotaResult | null;
  cursorQuota: UsageResult | null;
  grokQuota: UsageResult | null;
} | null = null;
let lastClaudeUse: ClaudeUsageSnapshot | null = null;

export async function snapshotLegs() {
  const ide = processNameProbe(listProcessNames);
  const antiUp = await antigravityReachable();
  const antiModel = antiUp ? await readAntigravityActiveModel().catch(() => null) : null;
  const claude = await claudeCliStatus().catch(() => ({
    installed: hasClaudeCredentials(),
    loggedIn: hasClaudeCredentials(),
  }));
  const claudeUse = await claudeOauthUsage().catch(() => null);
  if (claudeUse) lastClaudeUse = claudeUse;
  const shown = claudeUse ?? lastClaudeUse;
  const claudeAuthed = claude.loggedIn || hasClaudeCredentials() || Boolean(shown);
  const cursor = await probeCursorLeg(ide, cursorCredits());
  const flags = candidacyFlags(cursor);
  const credits = await cursorCredits().snapshot();
  // Cursor and Antigravity answer through their command-line tools now. An open window is not needed.
  const cursorCli = await cliLegReadiness("cursor");
  const antigravityCli = await cliLegReadiness("antigravity");
  const grokCli = await cliLegReadiness("grok");
  const legs = LEG_CATALOG.map((meta) => {
    if (meta.id === "cursor") {
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: cursorCli.ready,
        quotaOk: cursorCli.ready,
        available: cursorCli.ready,
        disabledReason: cursorCli.ready ? undefined : "cli_not_ready",
        model: cursorCli.ready ? "Auto" : null,
        rank: cursorCli.ready ? 40 : 0,
        enabled: cursorCli.ready,
        connected: cursorCli.ready,
      };
    }
    if (meta.id === "claude") {
      const on = (claude.installed || claudeAuthed) && claudeAuthed;
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: claudeAuthed,
        quotaOk: on,
        available: on,
        disabledReason: on ? undefined : claude.installed ? "login_required" : "not_configured",
        model: on ? "claude.ai" : null,
        rank: on ? 25 : 0,
        enabled: on,
        connected: on,
      };
    }
    if (meta.id === "antigravity") {
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: antigravityCli.ready,
        quotaOk: antigravityCli.ready,
        available: antigravityCli.ready,
        disabledReason: antigravityCli.ready ? undefined : "cli_not_ready",
        model: antigravityCli.ready ? antiModel || "Claude Sonnet 5.5" : null,
        rank: antigravityCli.ready ? 30 : 0,
        enabled: antigravityCli.ready,
        connected: antigravityCli.ready,
      };
    }
    if (meta.id === "grok") {
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: grokCli.ready,
        quotaOk: grokCli.ready,
        available: grokCli.ready,
        disabledReason: grokCli.ready ? undefined : "cli_not_ready",
        model: grokCli.ready ? "Grok 4.7" : null,
        rank: grokCli.ready ? 35 : 0,
        enabled: grokCli.ready,
        connected: grokCli.ready,
      };
    }
    return {
      id: meta.id,
      label: meta.label,
      setup: meta.setup,
      hasCredentials: false,
      quotaOk: false,
      available: false,
      disabledReason: "not_configured",
      model: null,
      rank: 0,
      enabled: false,
      connected: false,
    };
  });
  const ranked = legs.filter((l) => l.enabled);
  const best = pickBestAvailable(ranked);
  const now = Date.now();
  if (!usageCache || now - usageCache.at > 30_000) {
    // Headless Cursor account first; CDP chip only as fallback when that fails.
    const cursorQuota = await readCursorQuota().catch(() => null);
    const liveChip =
      cursorQuota?.ok && cursorQuota.d7Left !== null
        ? null
        : await scrapeCursorUsageChip().catch(() => null);
    const antiProducts = antiUp ? await scrapeAntigravityUsage().catch(() => []) : [];
    // Antigravity's own usage command. The reader keeps its answer for ten minutes.
    const agyPath = antigravityCli.ready ? antigravityCli.tool?.path : null;
    const agy = agyPath ? await readAntigravityQuota(agyPath).catch(() => null) : null;
    const grokQuota = grokCli.ready ? await readGrokQuota().catch(() => null) : null;
    usageCache = {
      at: now,
      live: liveChip,
      anti: antiProducts,
      agy,
      cursorQuota,
      grokQuota,
    };
  }
  const live = usageCache.live;
  const agyQuota = usageCache.agy;
  const cursorQuota = usageCache.cursorQuota;
  const grokQuota = usageCache.grokQuota;
  const base =
    live ??
    (cursorQuota?.ok && cursorQuota.d7Left !== null
      ? {
          mode: "left" as const,
          source: "chip" as const,
          products: [
            {
              id: "cursor",
              program: "cursor",
              label: "Cursor",
              name: "Cursor",
              models: "From Cursor account",
              h5Left: cursorQuota.h5Left,
              d7Left: cursorQuota.d7Left,
              reset7d: cursorQuota.reset7d ?? "period",
              h5Disabled: true,
            },
          ],
        }
      : stubUsage(0));
  const usage = { ...base, products: base.products.map((p) => ({ ...p })) };
  const antiProducts = usageCache.anti;
  for (const product of antiProducts) usage.products.push(product);
  if (claudeAuthed || shown) {
    usage.products.push({
      id: "claude",
      program: "claude",
      label: "Claude Code",
      name: "Claude Code",
      models: [
        shown
          ? `Session ${shown.sessionLeft}% left · week ${shown.weekLeft}% left`
          : "Pro · sign in with the Claude Code CLI to load remaining tokens",
        // A model that Claude Code refused for lack of credits is held for a while; say so here.
        ...Object.entries(creditHolds(Date.now()))
          .filter(([id]) => id.startsWith("claude:"))
          .map(([id, minutes]) => `${ladderLabel(id)} out of credits, retry in ${minutes} min`),
      ].join(" · "),
      h5Left: shown?.sessionLeft ?? null,
      d7Left: shown?.weekLeft ?? null,
      reset5h: shown?.reset5h ?? null,
      reset7d: shown?.reset7d ?? null,
      h5Disabled: !shown,
    });
  }
  const actions = await readActionsMinutes();
  if (actions) {
    const left = Math.max(0, actions.included - actions.used);
    usage.products.push({
      id: "actions",
      program: "actions",
      label: "GitHub Actions",
      name: "GitHub Actions",
      models: `${left} of ${actions.included} minutes left`,
      h5Left: null,
      d7Left: actions.leftPct,
      reset7d: "included",
      h5Disabled: true,
    });
  }
  applyCliMeters({
    usage,
    live,
    cursorReady: cursorCli.ready,
    antigravityReady: antigravityCli.ready,
    grokReady: grokCli.ready,
    antiProducts,
    agyQuota,
    cursorQuota,
    grokQuota,
    now: Date.now(),
  });
  usage.source = usage.products.length > 1 ? "chip" : usage.source;
  // A family whose 5-hour or weekly window is empty is held until that window resets. The note goes on its meter.
  const holds = applyUsageHolds(usage.products, now);
  for (const product of usage.products) {
    const note = holds.find((hold) => hold.quota === familyOf(product.id))?.note;
    if (note) product.models = `${product.models} · ${note}`;
  }
  const cursorLeft = usage.products.find((p) => p.id === "cursor")?.d7Left ?? null;
  const antiGroups = antigravityGroups(usage.products, agyQuota?.ok ? agyQuota.quota : null);
  const inventory = ladderInventory({
    cursorLeft,
    groups: antiGroups,
    claudeOn: claude.loggedIn || Boolean(claudeUse),
    antiOn: antigravityCli.ready,
    grokOn: grokCli.ready,
    poolOn: false,
    creditsOut: creditHolds(Date.now()),
  });
  return {
    legs,
    bestLeg: best,
    cursor,
    models: inventory,
    poolModels: [],
    usage,
    antiGroups,
    pickedModel: flags.model ?? credits.bestModel ?? pickForPreset("balanced").id,
  };
}
