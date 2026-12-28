import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Clean-room package manager detector (inspired by affaan-m/ECC scripts/lib/package-manager.js).
 * Resolves pnpm / npm / yarn / bun for any target repo so verification never blindly assumes pnpm.
 */

export type PackageManagerName = "pnpm" | "npm" | "yarn" | "bun";

export type PackageManagerSpec = {
  name: PackageManagerName;
  source: "env" | "packageJson" | "lockfile" | "default";
  run: (script: string) => string;
  exec: (cmd: string) => string;
  install: string;
  test: string;
};

const VALID_PMS = new Set<PackageManagerName>(["pnpm", "npm", "yarn", "bun"]);

function makeSpec(
  name: PackageManagerName,
  source: PackageManagerSpec["source"],
): PackageManagerSpec {
  const run = (script: string) =>
    name === "npm" ? `npm run ${script}` : name === "yarn" ? `yarn ${script}` : `${name} ${script}`;
  const exec = (cmd: string) =>
    name === "npm"
      ? `npx ${cmd}`
      : name === "pnpm"
        ? `pnpm exec ${cmd}`
        : name === "bun"
          ? `bunx ${cmd}`
          : `yarn ${cmd}`;
  return {
    name,
    source,
    run,
    exec,
    install: `${name} install`,
    test: name === "npm" ? "npm test" : `${name} test`,
  };
}

/** Detects the JS/TS package manager from env override, packageManager field, or lockfile. */
export function detectPackageManager(
  repoRoot: string,
  env: Record<string, string | undefined> = process.env,
): PackageManagerSpec {
  const fromEnv = env.IRIS_PACKAGE_MANAGER?.trim().toLowerCase() as PackageManagerName | undefined;
  if (fromEnv && VALID_PMS.has(fromEnv)) return makeSpec(fromEnv, "env");

  try {
    const pkgPath = join(repoRoot, "package.json");
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { packageManager?: unknown };
      if (typeof pkg.packageManager === "string") {
        const prefix = pkg.packageManager.split("@")[0]?.trim().toLowerCase() as PackageManagerName;
        if (VALID_PMS.has(prefix)) return makeSpec(prefix, "packageJson");
      }
    }
  } catch {
    // Fall through to lockfile detection.
  }

  const lockChecks: ReadonlyArray<[string, PackageManagerName]> = [
    ["pnpm-lock.yaml", "pnpm"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
    ["yarn.lock", "yarn"],
    ["package-lock.json", "npm"],
  ];
  for (const [lockfile, name] of lockChecks) {
    if (existsSync(join(repoRoot, lockfile))) return makeSpec(name, "lockfile");
  }
  return makeSpec("pnpm", "default");
}
