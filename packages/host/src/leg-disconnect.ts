import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";

/**
 * Every leg in the Legs list, in the catalog's order, so each row can offer Disconnect. A disconnected leg is never used:
 * command-line legs fail the readiness gate in cli-leg-registry.ts; the other legs read as not connected, their models
 * drop out of the ladder (see gateLegModels), and bots skip them (bot-cli-fallback.ts). The program and its sign-in stay
 * on this computer; only Iris stops using them. Connect puts a leg back.
 */
export const DISCONNECTABLE_LEGS = [
  "venice",
  "cursor",
  "claude",
  "antigravity",
  "grok",
  "codex",
  "muse",
  "opencode",
  "aider",
  "cline",
  "kiro",
  "fx",
  "copilot",
  "pi",
  "llamacpp",
  "ollama",
  "comfyui",
  "audio",
] as const;

export type DisconnectableLeg = (typeof DISCONNECTABLE_LEGS)[number];

export function isDisconnectableLeg(id: string): id is DisconnectableLeg {
  return (DISCONNECTABLE_LEGS as readonly string[]).includes(id);
}

function disconnectFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "legs-disconnected.json");
}

/** The legs now disconnected, in the catalog's order. Names Iris does not know are ignored. */
export function disconnectedLegs(): DisconnectableLeg[] {
  const raw = safeReadJson<unknown>(disconnectFile(), []);
  const listed = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  return DISCONNECTABLE_LEGS.filter((id) => listed.includes(id));
}

export function isLegDisconnected(id: string): boolean {
  return disconnectedLegs().some((d) => d === id);
}

/** Saves one leg's state and returns the legs now disconnected. */
export function setLegDisconnected(
  id: DisconnectableLeg,
  disconnected: boolean,
): DisconnectableLeg[] {
  const set = new Set<string>(disconnectedLegs());
  if (disconnected) set.add(id);
  else set.delete(id);
  const next = DISCONNECTABLE_LEGS.filter((leg) => set.has(leg));
  atomicWriteJson(disconnectFile(), next);
  return next;
}

/** A leg's models for the ladder: none while the leg is disconnected, so routing never picks them. */
export function gateLegModels<T>(leg: string, models: readonly T[]): T[] {
  return isLegDisconnected(leg) ? [] : [...models];
}

/** What a disconnected leg reports in the status: not connected, not enabled, and nothing for routing to pick. */
const DISCONNECTED_FIELDS = {
  connected: false,
  enabled: false,
  available: false,
  quotaOk: false,
  rank: 0,
  model: null,
  authLost: false,
  disabledReason: "disconnected",
  setup: "Disconnected in Iris. Connect it in the Legs sheet to use it again.",
  disconnected: true,
} as const;

/**
 * The status legs with the given ones marked disconnected. Every leg in DISCONNECTABLE_LEGS is marked disconnectable, so
 * the Legs sheet can offer Disconnect while the leg is in use.
 */
export function withDisconnectedLegs<T extends { id: string }>(
  legs: readonly T[],
  off: readonly string[],
): T[] {
  return legs.map((leg) => {
    const base = isDisconnectableLeg(leg.id) ? { ...leg, disconnectable: true } : leg;
    return off.includes(leg.id) ? { ...base, ...DISCONNECTED_FIELDS } : base;
  }) as T[];
}
