import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { verifyCommandsFrom } from "./checks.js";

const LOCKFILES = ["pnpm-lock.yaml", "yarn.lock", "package-lock.json"];

/** The check commands for a repo folder. A missing or unreadable package.json gives none. */
export function repoVerifyCommands(root: string): string[] {
  try {
    const file = join(root, "package.json");
    const pkg = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
    const lockfiles = LOCKFILES.filter((name) => existsSync(join(root, name)));
    return verifyCommandsFrom(pkg, lockfiles);
  } catch {
    return [];
  }
}
