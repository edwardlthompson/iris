/**
 * The connector settings file, ~/.iris/connectors.json (or IRIS_HOME). Read on each tool call, so a
 * change takes effect without restarting the host. Values are never logged.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { decryptAtRest, encryptAtRest } from "../at-rest-crypto.js";
import { readStateFile } from "../state-file.js";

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
  // Rule R-02: a file that cannot be decrypted or parsed is kept aside, never written over as empty.
  return readStateFile<ConnectorSettings>(file, {}, (text) => {
    const raw = JSON.parse(decryptAtRest(text.trim())) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw new Error("expected a JSON object");
    const out: ConnectorSettings = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        out[id] = value as Record<string, unknown>;
      }
    }
    return out;
  });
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
