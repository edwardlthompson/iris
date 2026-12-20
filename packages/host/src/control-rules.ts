import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { HOOK_EVENTS, RULED_TOOLS } from "./pool-policy.js";
import { lockedRepo } from "./workspace-lock.js";

type Send = (payload: Record<string, unknown>) => void;

/** The two rule files the phone's Repo rules sheet edits, by the name the sheet sends. */
export const RULES_FILES = {
  permissions: ".iris/permissions.json",
  hooks: ".iris/hooks.json",
} as const;

export type RulesFile = keyof typeof RULES_FILES;

const DEFAULT_TEXT: Record<RulesFile, string> = {
  permissions: `${JSON.stringify({ allow: [], deny: [], tools: { allow: [], deny: [] }, network: { allow: [] } }, null, 2)}\n`,
  hooks: `${JSON.stringify(Object.fromEntries(HOOK_EVENTS.map((event) => [event, []])), null, 2)}\n`,
};

const MAX_TEXT = 64 * 1024;
const MAX_COMMANDS_PER_EVENT = 4;
const MAX_COMMAND_LENGTH = 500;
const HOST_NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;

function isRulesFile(value: unknown): value is RulesFile {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(RULES_FILES, value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A list of strings, or an error naming the field. An absent field is an empty list. */
function stringList(value: unknown, field: string): string[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
    return `${field} must be a list of text entries.`;
  }
  return value as string[];
}

/**
 * Checks rule text before anything is written. Returns the first problem in words the phone can show, or null when the
 * text is safe to save. A tool rule may name only the tools the rules cover, and a network entry must be a host name.
 */
export function checkRulesText(file: RulesFile, text: string): string | null {
  if (text.length > MAX_TEXT) return "The rules are too long to save.";
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return "The text is not valid JSON.";
  }
  if (!isPlainObject(parsed)) return "The rules must be one JSON object.";
  return file === "permissions" ? checkPermissions(parsed) : checkHooks(parsed);
}

function checkPermissions(obj: Record<string, unknown>): string | null {
  for (const field of ["allow", "deny"] as const) {
    const list = stringList(obj[field], field);
    if (typeof list === "string") return list;
  }
  if (obj.tools !== undefined) {
    if (!isPlainObject(obj.tools)) return "tools must be an object with allow and deny lists.";
    for (const field of ["allow", "deny"] as const) {
      const list = stringList(obj.tools[field], `tools.${field}`);
      if (typeof list === "string") return list;
      for (const rule of list) {
        const tool = rule.split(":")[0] ?? "";
        if (!(RULED_TOOLS as readonly string[]).includes(tool)) {
          return `Unknown tool in the rule "${rule}". The rules cover ${RULED_TOOLS.join(", ")}.`;
        }
      }
    }
  }
  if (obj.network !== undefined) {
    if (!isPlainObject(obj.network)) return "network must be an object with an allow list.";
    const hosts = stringList(obj.network.allow, "network.allow");
    if (typeof hosts === "string") return hosts;
    for (const entry of hosts) {
      const host = entry.startsWith("*.") ? entry.slice(2) : entry;
      if (!HOST_NAME.test(host))
        return `"${entry}" is not a host name. Enter a name such as api.example.com or *.example.com.`;
    }
  }
  return null;
}

function checkHooks(obj: Record<string, unknown>): string | null {
  for (const [event, commands] of Object.entries(obj)) {
    if (!(HOOK_EVENTS as readonly string[]).includes(event)) {
      return `Unknown hook event ${event}. Use ${HOOK_EVENTS.join(", ")}.`;
    }
    const list = stringList(commands, event);
    if (typeof list === "string") return list;
    if (list.length > MAX_COMMANDS_PER_EVENT) return `${event} takes at most four commands.`;
    if (list.some((command) => command.length > MAX_COMMAND_LENGTH)) {
      return `A ${event} command is longer than ${MAX_COMMAND_LENGTH} characters.`;
    }
  }
  return null;
}

/**
 * `repo_rules_get` and `repo_rules_save` from the phone: read or replace one of the two rule files in the locked repo.
 * A save is checked first, and a file that fails the check is not written. Returns true when the message was one of these,
 * so the control chain stops there.
 */
export async function handleRulesMessage(
  msg: { type: string } & Record<string, unknown>,
  send: Send,
  root = lockedRepo().path,
): Promise<boolean> {
  if (msg.type === "repo_rules_get") {
    const file = msg.file;
    if (!isRulesFile(file)) {
      send({
        type: "repo_rules_result",
        ok: false,
        file: String(file ?? ""),
        error: "Unknown rules file.",
        text: "",
      });
      return true;
    }
    const path = targetPath(root, file);
    const exists = existsSync(path);
    const text = exists ? await readFile(path, "utf8") : DEFAULT_TEXT[file];
    send({ type: "repo_rules_result", ok: true, file, exists, path: RULES_FILES[file], text });
    return true;
  }
  if (msg.type === "repo_rules_save") {
    const file = msg.file;
    if (!isRulesFile(file)) {
      send({
        type: "repo_rules_saved",
        ok: false,
        file: String(file ?? ""),
        error: "Unknown rules file.",
      });
      return true;
    }
    const text = typeof msg.text === "string" ? msg.text : "";
    const problem = checkRulesText(file, text);
    if (problem) {
      send({ type: "repo_rules_saved", ok: false, file, error: problem });
      return true;
    }
    const path = targetPath(root, file);
    await mkdir(dirname(path), { recursive: true });
    const temp = `${path}.${process.pid}.tmp`;
    await writeFile(temp, text, "utf8");
    await rename(temp, path);
    send({ type: "repo_rules_saved", ok: true, file, path: RULES_FILES[file] });
    return true;
  }
  return false;
}

function targetPath(root: string, file: RulesFile): string {
  return join(resolve(root), ...RULES_FILES[file].split("/"));
}
