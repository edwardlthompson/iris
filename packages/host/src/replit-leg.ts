/**
 * Honest Replit Free Mode companion/handoff leg.
 * Replit Free Mode (https://replit.com/blog/replit-introduces-free-mode) is a proprietary UI-only
 * web workspace mode with NO official public REST API, CLI, SDK, or ACP headless endpoint.
 * Iris never fakes scraping or bypasses Replit auth/CAPTCHAs; this tracks mode, cooldown allowance,
 * and safe workspace handoff URLs.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { irisHome } from "./iris-home.js";

export type ReplitMode = "free" | "power" | "max";

export const REPLIT_FREE_MODE_URL = "https://replit.com/blog/replit-introduces-free-mode";
export const REPLIT_LEG_REASON =
  "Replit Free Mode is UI-only inside the Replit web workspace; no official public API, CLI, SDK, or ACP headless endpoint exists. Use open-workspace handoff instead.";

export const REPLIT_LEG_CAPABILITIES = {
  headless: false,
  streaming: false,
  toolApproval: false,
  apiAvailable: false,
  acpAvailable: false,
  uiOnly: true,
  modes: ["free", "power", "max"] as readonly ReplitMode[],
  reason: REPLIT_LEG_REASON,
} as const;

export type ReplitLegState = {
  mode: ReplitMode;
  workspaceUrl?: string | undefined;
  cooldownEndsAt?: number | undefined;
  weeklyResetAt?: number | undefined;
  updatedAt: number;
};

export function validateReplitWorkspaceUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const ok =
      host === "replit.com" ||
      host.endsWith(".replit.com") ||
      host.endsWith(".replit.app") ||
      host.endsWith(".replit.dev");
    return ok ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function statePath(home = irisHome()): string {
  return join(home, "replit-leg.json");
}

export function readReplitLegState(home = irisHome()): ReplitLegState {
  const p = statePath(home);
  if (!existsSync(p)) return { mode: "free", updatedAt: 0 };
  try {
    const parsed = JSON.parse(readFileSync(p, "utf8")) as Partial<ReplitLegState>;
    const mode: ReplitMode =
      parsed.mode === "power" || parsed.mode === "max" ? parsed.mode : "free";
    const workspaceUrl =
      typeof parsed.workspaceUrl === "string"
        ? (validateReplitWorkspaceUrl(parsed.workspaceUrl) ?? undefined)
        : undefined;
    return {
      mode,
      ...(workspaceUrl ? { workspaceUrl } : {}),
      ...(typeof parsed.cooldownEndsAt === "number"
        ? { cooldownEndsAt: parsed.cooldownEndsAt }
        : {}),
      ...(typeof parsed.weeklyResetAt === "number" ? { weeklyResetAt: parsed.weeklyResetAt } : {}),
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    };
  } catch {
    return { mode: "free", updatedAt: 0 };
  }
}

export function saveReplitLegState(
  patch: Partial<Omit<ReplitLegState, "updatedAt">>,
  home = irisHome(),
  now = Date.now(),
): ReplitLegState {
  const prev = readReplitLegState(home);
  const mode: ReplitMode =
    patch.mode === "power" || patch.mode === "max" || patch.mode === "free"
      ? patch.mode
      : prev.mode;
  let workspaceUrl = prev.workspaceUrl;
  if (patch.workspaceUrl !== undefined) {
    const valid =
      patch.workspaceUrl === "" ? undefined : validateReplitWorkspaceUrl(patch.workspaceUrl);
    if (patch.workspaceUrl !== "" && !valid) {
      throw new Error(
        "Replit workspace URL must be an https:// URL on replit.com, .replit.app, or .replit.dev.",
      );
    }
    workspaceUrl = valid ?? undefined;
  }
  const next: ReplitLegState = {
    mode,
    ...(workspaceUrl ? { workspaceUrl } : {}),
    ...(patch.cooldownEndsAt !== undefined
      ? { cooldownEndsAt: patch.cooldownEndsAt }
      : prev.cooldownEndsAt !== undefined
        ? { cooldownEndsAt: prev.cooldownEndsAt }
        : {}),
    ...(patch.weeklyResetAt !== undefined
      ? { weeklyResetAt: patch.weeklyResetAt }
      : prev.weeklyResetAt !== undefined
        ? { weeklyResetAt: prev.weeklyResetAt }
        : {}),
    updatedAt: now,
  };
  const p = statePath(home);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(next, null, 2), "utf8");
  return next;
}

export function replitLegStatus(home = irisHome(), now = Date.now()) {
  const state = readReplitLegState(home);
  const cooldownRemainingMs =
    state.cooldownEndsAt && state.cooldownEndsAt > now ? state.cooldownEndsAt - now : 0;
  return {
    id: "replit" as const,
    label: "Replit (Free Mode · UI handoff)",
    capabilities: REPLIT_LEG_CAPABILITIES,
    state,
    cooldownActive: cooldownRemainingMs > 0,
    cooldownRemainingMs,
    launchUrl: state.workspaceUrl ?? "https://replit.com",
    docsUrl: REPLIT_FREE_MODE_URL,
  };
}
