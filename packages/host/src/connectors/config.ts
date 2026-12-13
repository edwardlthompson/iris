/**
 * The connector settings file, ~/.iris/connectors.json (or IRIS_HOME). Read on each tool call, so a
 * change takes effect without restarting the host. Values are never logged.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type ConnectorSettings = Record<string, Record<string, unknown>>;

export function irisHomeDir(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

export function connectorSettingsFile(): string {
  return join(irisHomeDir(), "connectors.json");
}

/** Every entry in connectors.json. A missing or unreadable file gives no settings. */
export function readConnectorSettings(file: string = connectorSettingsFile()): ConnectorSettings {
  if (!existsSync(file)) return {};
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: ConnectorSettings = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        out[id] = value as Record<string, unknown>;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** One text setting of a connector, or undefined when it is missing or blank. */
export function settingText(
  settings: ConnectorSettings,
  id: string,
  key: string,
): string | undefined {
  const v = settings[id]?.[key];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
