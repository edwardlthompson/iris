/**
 * Pure rules for "Install all" on the phone: what to confirm, how a step reads, how the run ends.
 * No DOM and no sockets. The computer runs the steps. This file only decides what the person sees.
 */
import { commandFor } from "./cli-setup-model.js";

/** The tools that are not installed on the computer yet, in the order the computer lists them. */
export function missingTools(reply) {
  if (!reply || !Array.isArray(reply.tools) || !Array.isArray(reply.catalog)) return [];
  const byId = new Map(reply.catalog.map((entry) => [entry.id, entry]));
  return reply.tools
    .filter((tool) => !tool.installed && byId.has(tool.id))
    .map((tool) => byId.get(tool.id))
    .filter((entry) => commandFor(entry, reply.platform) !== null);
}

/**
 * The lines the confirmation shows before anything runs: the tool, where its install comes from, and
 * the exact command. The person reads these before they tap Install.
 */
export function confirmLines(reply, ids) {
  const catalog = Array.isArray(reply?.catalog) ? reply.catalog : [];
  return ids
    .map((id) => catalog.find((entry) => entry.id === id))
    .filter((entry) => entry && commandFor(entry, reply.platform) !== null)
    .map((entry) => `${entry.name}, from ${entry.installSource}: ${commandFor(entry, reply.platform)}`);
}

/** The short word shown next to a step while it runs. */
export function progressLabel(state) {
  if (state === "running") return "Working on it";
  if (state === "waiting") return "Waiting for you";
  if (state === "ok") return "Done";
  if (state === "failed") return "Needs attention";
  return "";
}

/** A one-line result for the whole run. */
export function resultSummary(results) {
  const list = Array.isArray(results) ? results : [];
  const finished = list.filter((r) => r.ok).length;
  const attention = list.length - finished;
  const base = `${finished} of ${list.length} steps finished.`;
  return attention > 0 ? `${base} ${attention} needs attention.` : base;
}
