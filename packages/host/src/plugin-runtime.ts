import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { scanSkillSecurity } from "./skill-runtime.js";
import { assertSafePublicUrlWithDns } from "./ssrf-guard.js";

export interface LoadedPluginManifest {
  name: string;
  version: string;
  description?: string;
  format: "iris" | "cursor" | "claude";
  enabled: boolean;
  skills: string[];
  hooks: string[];
  mcpServers: string[];
  sha256: string;
  securityOk: boolean;
  findings: ReturnType<typeof scanSkillSecurity>["findings"];
}

function pluginsDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "plugins");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Inspect and validate an Iris, Cursor (`.cursor-plugin/plugin.json`), or Claude plugin manifest (D-019, D-020, D-021). */
export function inspectPluginManifest(rawJson: string): LoadedPluginManifest | null {
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    if (!obj || typeof obj.name !== "string") return null;
    const files =
      obj.files && typeof obj.files === "object" && !Array.isArray(obj.files)
        ? (obj.files as Record<string, string>)
        : {};
    const skills = Array.isArray(obj.skills)
      ? obj.skills.map(String)
      : Object.keys(files).filter((k) => k.endsWith("SKILL.md"));
    const hooks = Array.isArray(obj.hooks)
      ? obj.hooks.map(String)
      : Object.keys(files).filter((k) => /hook/i.test(k));
    const mcpServers = Array.isArray(obj.mcpServers)
      ? obj.mcpServers.map(String)
      : obj.mcpServers && typeof obj.mcpServers === "object"
        ? Object.keys(obj.mcpServers as Record<string, unknown>)
        : [];
    const format: LoadedPluginManifest["format"] =
      obj.cursorPlugin || String(obj.schema || "").includes("cursor")
        ? "cursor"
        : obj.claudePlugin || String(obj.schema || "").includes("claude")
          ? "claude"
          : "iris";
    const resources = Object.entries(files).map(([relPath, content]) => ({
      relPath,
      content: String(content),
    }));
    const scan = scanSkillSecurity(rawJson, resources);
    return {
      name: obj.name.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase(),
      version: String(obj.version || "1.0.0"),
      ...(typeof obj.description === "string" ? { description: obj.description } : {}),
      format,
      enabled: obj.enabled !== false,
      skills,
      hooks,
      mcpServers,
      sha256: createHash("sha256").update(rawJson).digest("hex"),
      securityOk: scan.ok,
      findings: scan.findings,
    };
  } catch {
    return null;
  }
}

/** Import a `.cursor-plugin/plugin.json` or `.iris-plugin.json` bundle after security scan (D-020, D-021). */
export function installPluginFromJson(rawJson: string): {
  ok: boolean;
  manifest?: LoadedPluginManifest;
  error?: string;
} {
  const manifest = inspectPluginManifest(rawJson);
  if (!manifest) return { ok: false, error: "Invalid plugin manifest JSON." };
  if (!manifest.securityOk) {
    return { ok: false, manifest, error: "Blocked by plugin static security scan." };
  }
  const fp = join(pluginsDir(), `${manifest.name}.iris-plugin.json`);
  writeFileSync(fp, rawJson, "utf8");
  return { ok: true, manifest };
}

/** Load a local `.cursor-plugin/plugin.json` from a repository directory if present (D-020). */
export function loadCursorPluginFromRepo(repoRoot: string): LoadedPluginManifest | null {
  const fp = join(repoRoot, ".cursor-plugin", "plugin.json");
  if (!existsSync(fp)) return null;
  try {
    return inspectPluginManifest(readFileSync(fp, "utf8"));
  } catch {
    return null;
  }
}

export function searchInstalledPlugins(query = ""): LoadedPluginManifest[] {
  const q = query.trim().toLowerCase();
  const dir = pluginsDir();
  return readdirSync(dir)
    .filter((f) => f.endsWith(".iris-plugin.json"))
    .map((f) => inspectPluginManifest(readFileSync(join(dir, f), "utf8")))
    .filter((m): m is LoadedPluginManifest => m !== null)
    .filter((m) => !q || `${m.name} ${m.description || ""} ${m.format}`.toLowerCase().includes(q));
}

export interface PluginRegistryEntry {
  name: string;
  version: string;
  description?: string;
  sha256?: string;
  manifestUrl?: string;
  permissions?: string[];
}

/** Summarize requested capabilities/permissions for preview before install (D-021). */
export function previewPluginPermissions(manifest: LoadedPluginManifest): {
  skills: number;
  hooks: number;
  mcpServers: number;
  riskLevel: "low" | "medium" | "high";
  findings: number;
} {
  const high = manifest.findings.some((f) => f.severity === "high");
  const riskLevel = high
    ? "high"
    : manifest.hooks.length > 0 || manifest.mcpServers.length > 0
      ? "medium"
      : "low";
  return {
    skills: manifest.skills.length,
    hooks: manifest.hooks.length,
    mcpServers: manifest.mcpServers.length,
    riskLevel,
    findings: manifest.findings.length,
  };
}

/** Uninstall an installed `.iris-plugin.json` bundle by slug (D-021). */
export function uninstallPlugin(name: string): boolean {
  const slug = String(name || "")
    .replace(/[^a-z0-9_-]+/gi, "-")
    .toLowerCase();
  const fp = join(pluginsDir(), `${slug}.iris-plugin.json`);
  if (!existsSync(fp)) return false;
  unlinkSync(fp);
  return true;
}

/** Fetch a remote plugin registry JSON catalog with SSRF/DNS pinning (D-021). */
export async function fetchPluginRegistry(
  catalogUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; entries: PluginRegistryEntry[]; error?: string }> {
  if (fetchFn === fetch) {
    const safe = await assertSafePublicUrlWithDns(catalogUrl);
    if (!safe.ok) return { ok: false, entries: [], error: safe.error };
  }
  try {
    const res = await fetchFn(catalogUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
      headers: { accept: "application/json" },
    });
    if (!res.ok) return { ok: false, entries: [], error: `Registry HTTP ${res.status}` };
    const data = (await res.json()) as { plugins?: unknown };
    const arr = Array.isArray(data) ? data : Array.isArray(data?.plugins) ? data.plugins : [];
    const entries: PluginRegistryEntry[] = arr
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .filter((x) => typeof x.name === "string" && typeof x.version === "string")
      .map((x) => ({
        name: String(x.name),
        version: String(x.version),
        ...(typeof x.description === "string" ? { description: x.description } : {}),
        ...(typeof x.sha256 === "string" ? { sha256: x.sha256 } : {}),
        ...(typeof x.manifestUrl === "string" ? { manifestUrl: x.manifestUrl } : {}),
        ...(Array.isArray(x.permissions) ? { permissions: x.permissions.map(String) } : {}),
      }));
    return { ok: true, entries };
  } catch (err) {
    return { ok: false, entries: [], error: err instanceof Error ? err.message : String(err) };
  }
}

/** Compare installed plugins against a registry catalog to report available updates (D-021). */
export function checkPluginUpdates(
  catalog: PluginRegistryEntry[],
): Array<{ name: string; installed: string; latest: string }> {
  const installed = new Map(searchInstalledPlugins().map((p) => [p.name, p.version]));
  const updates: Array<{ name: string; installed: string; latest: string }> = [];
  for (const entry of catalog) {
    const slug = entry.name.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
    const cur = installed.get(slug);
    if (cur && cur !== entry.version) {
      updates.push({ name: slug, installed: cur, latest: entry.version });
    }
  }
  return updates;
}
