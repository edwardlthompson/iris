const CHECK_SCRIPTS = ["typecheck", "lint", "test"];

type PackageLike = { scripts?: Record<string, string> } | null;

/**
 * The repo's own pass-or-fail commands, in a fixed order, run with the package manager its lockfile
 * names. Only scripts the package defines are listed.
 */
export function verifyCommandsFrom(pkg: PackageLike, lockfiles: string[]): string[] {
  const runner = lockfiles.includes("pnpm-lock.yaml")
    ? "pnpm"
    : lockfiles.includes("yarn.lock")
      ? "yarn"
      : "npm run";
  const scripts = pkg?.scripts ?? {};
  return CHECK_SCRIPTS.filter((name) => typeof scripts[name] === "string").map(
    (name) => `${runner} ${name}`,
  );
}
