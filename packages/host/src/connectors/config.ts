/**
 * The connector settings file, ~/.iris/connectors.json (or IRIS_HOME). Read on each tool call, so a
 * change takes effect without restarting the host. Values are never logged.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { decryptAtRest, encryptAtRest } from "../at-rest-crypto.js";

export type ConnectorSettings = Record<string, Record<string, unknown>>;

export function irisHomeDir(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

export function connectorSettingsFile(): string {
  return join(irisHomeDir(), "connectors.json");
}

/** Write connector settings encrypted at rest via AES-256-GCM (D-013, X-022). */
export function writeConnectorSettings(
  settings: ConnectorSettings,
  file: string = connectorSettingsFile(),
): void {
  mkdirSync(dirname(file), { recursive: true });
  const payload = encryptAtRest(JSON.stringify(settings, null, 2));
  writeFileSync(file, payload + "\n", { encoding: "utf8", mode: 0o600 });
}

/** Every entry in connectors.json (supports both encrypted and legacy plaintext). */
export function readConnectorSettings(file: string = connectorSettingsFile()): ConnectorSettings {
  if (!existsSync(file)) return {};
  try {
    const content = decryptAtRest(readFileSync(file, "utf8").trim());
    const raw = JSON.parse(content) as unknown;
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
