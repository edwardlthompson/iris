import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface WorkspaceRootEntry {
  name: string;
  path: string;
}

/** Parse a VS Code `.code-workspace` multi-root manifest file (A-076). */
export function parseCodeWorkspaceFile(filePath: string): WorkspaceRootEntry[] {
  const abs = resolve(filePath);
  if (!existsSync(abs)) return [];
  try {
    const raw = readFileSync(abs, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const parsed = JSON.parse(raw) as { folders?: Array<{ path?: string; name?: string }> };
    const base = dirname(abs);
    return (parsed.folders ?? [])
      .filter((f) => typeof f.path === "string" && f.path.trim())
      .map((f) => {
        const full = resolve(base, f.path!.trim());
        return { name: f.name?.trim() || full.split(/[\\/]/).pop() || full, path: full };
      });
  } catch {
    return [];
  }
}

export interface MonorepoPackageInfo {
  name: string;
  dir: string;
  hasTestScript: boolean;
}

/** Discover monorepo packages for package-scoped search/rules/verify commands (A-077). */
export function listMonorepoPackages(repoRoot: string): MonorepoPackageInfo[] {
  const absRoot = resolve(repoRoot);
  const dirs: string[] = [];
  for (const container of ["packages", "apps"]) {
    const base = join(absRoot, container);
    if (!existsSync(base)) continue;
    try {
      for (const entry of readdirSync(base, { withFileTypes: true })) {
        if (entry.isDirectory()) dirs.push(join(base, entry.name));
      }
    } catch {
      /* skip unreadable dir */
    }
  }
  const out: MonorepoPackageInfo[] = [];
  for (const d of dirs) {
    const pkgFile = join(d, "package.json");
    if (!existsSync(pkgFile)) continue;
    try {
      const pkg = JSON.parse(readFileSync(pkgFile, "utf8")) as {
        name?: string;
        scripts?: Record<string, string>;
      };
      out.push({
        name: pkg.name || d.split(/[\\/]/).pop() || d,
        dir: d,
        hasTestScript: Boolean(pkg.scripts?.test),
      });
    } catch {
      /* skip invalid package.json */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
