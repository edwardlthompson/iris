import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { detectPackageManager } from "./package-manager.js";
import { runBrowserAction } from "./pool-browser.js";
import { runLockedCommand } from "./pool-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const FRONTEND_FILE_RE = /\.(html|css|scss|jsx|tsx|vue|svelte|js|mjs)$/i;

export function hasFrontendEdits(changedPaths: string[]): boolean {
  return changedPaths.some(
    (p) =>
      FRONTEND_FILE_RE.test(p) &&
      /(?:apps|www|src|web|public|components)\//i.test(p.replace(/\\/g, "/")),
  );
}

function readScript(absRoot: string, name: string): string | null {
  try {
    const pkg = JSON.parse(readFileSync(join(absRoot, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    return pkg.scripts?.[name] ?? null;
  } catch {
    return null;
  }
}

/**
 * `pnpm typecheck` may run `tsc -b`, which writes build output into dist. A repo with no typecheck script keeps the
 * long-standing default. A script that emits is not run: use a no-emit tsc against a root tsconfig, or nothing.
 */
function safeTypecheck(absRoot: string): string | null {
  const pm = detectPackageManager(absRoot);
  const script = readScript(absRoot, "typecheck");
  if (script === null || /--noEmit\b/.test(script)) return pm.run("typecheck");
  return existsSync(join(absRoot, "tsconfig.json"))
    ? `${pm.exec("tsc --noEmit -p tsconfig.json")}`
    : null;
}

function findNearestManifestDir(absFile: string, absRoot: string, fileName: string): string | null {
  let dir = dirname(absFile);
  const rootLow = absRoot.toLowerCase();
  while (dir.toLowerCase().startsWith(rootLow)) {
    if (existsSync(join(dir, fileName))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return existsSync(join(absRoot, fileName)) ? absRoot : null;
}

function prefixCd(absRoot: string, targetDir: string, cmd: string): string {
  const rel = relative(absRoot, targetDir).replace(/\\/g, "/");
  if (!rel) return cmd;
  return process.platform === "win32"
    ? `cd /d ${rel.replace(/\//g, "\\")} && ${cmd}`
    : `cd ${rel} && ${cmd}`;
}

/** Pick a fast scoped verification command matching the modified files, or null if only docs/text changed. */
export function detectFastVerifyCommand(
  changedPaths: string[],
  root = lockedRepo().path,
): string | null {
  const absRoot = resolve(root);
  const codeFiles = changedPaths.filter((p) => /\.(ts|tsx|mts|cts|js|mjs|cjs)$/i.test(p));
  const hasTs = codeFiles.some((p) => /\.(ts|tsx|mts|cts)$/i.test(p));
  const hasPy = changedPaths.some((p) => /\.py$/i.test(p));
  const rsFiles = changedPaths.filter((p) => /\.rs$/i.test(p));
  const jvmFiles = changedPaths.filter((p) => /\.(kt|kts|java)$/i.test(p));
  if (codeFiles.length) {
    const pkgDir = existsSync(join(absRoot, "package.json"))
      ? absRoot
      : findNearestManifestDir(resolve(absRoot, codeFiles[0]!), absRoot, "package.json");
    if (pkgDir) {
      const safeFiles = codeFiles
        .slice(0, 8)
        .map(
          (f) => `"${relative(pkgDir, resolve(absRoot, f)).replace(/\\/g, "/").replace(/"/g, "")}"`,
        )
        .join(" ");
      const pm = detectPackageManager(pkgDir);
      const eslint =
        existsSync(join(pkgDir, "node_modules/.bin/eslint")) ||
        existsSync(join(pkgDir, "node_modules/.bin/eslint.cmd"));
      const typecheck = hasTs ? safeTypecheck(pkgDir) : null;
      const baseCmd = eslint
        ? typecheck
          ? `${pm.exec(`eslint ${safeFiles}`)} && ${typecheck}`
          : pm.exec(`eslint ${safeFiles}`)
        : hasTs
          ? typecheck
          : pm.run("lint");
      return baseCmd ? prefixCd(absRoot, pkgDir, baseCmd) : null;
    }
  }
  if (jvmFiles.length) {
    const win = process.platform === "win32";
    const wrapper = win ? "gradlew.bat" : "gradlew";
    const seen = new Set<string>();
    const cmds: string[] = [];
    for (const file of jvmFiles) {
      let dir = dirname(resolve(absRoot, file));
      while (dir.startsWith(absRoot)) {
        if (existsSync(join(dir, wrapper)) || existsSync(join(dir, "gradlew"))) {
          if (!seen.has(dir)) {
            seen.add(dir);
            const rel = relative(absRoot, dir).replace(/\\/g, "/");
            const task =
              existsSync(join(dir, "app", "build.gradle.kts")) ||
              existsSync(join(dir, "app", "build.gradle"))
                ? ":app:compileDebugKotlin --no-daemon"
                : existsSync(join(dir, "composeApp", "build.gradle.kts"))
                  ? ":composeApp:compileKotlin --no-daemon"
                  : "compileKotlin --no-daemon";
            const run = win ? "gradlew.bat" : "./gradlew";
            const cmd = rel
              ? win
                ? `cd /d ${rel.replace(/\//g, "\\")} && ${run} ${task}`
                : `cd ${rel} && ${run} ${task}`
              : `${run} ${task}`;
            cmds.push(cmd);
          }
          break;
        }
        const parent = dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
    }
    if (cmds.length) return cmds[0]!;
  }
  if (hasPy) return "ruff check .";
  if (rsFiles.length) {
    const cargoDir = findNearestManifestDir(resolve(absRoot, rsFiles[0]!), absRoot, "Cargo.toml");
    if (cargoDir) return prefixCd(absRoot, cargoDir, "cargo check");
  }
  return null;
}

/** Run the auto-verification command (and optional UI screenshot check for frontend edits) inside the locked repo. */
export async function runAutoVerify(
  changedPaths: string[],
  root = lockedRepo().path,
  opts?: { verifyUrl?: string },
): Promise<{
  ran: boolean;
  ok: boolean;
  command: string | null;
  output: string;
  screenshotPath?: string;
}> {
  const cmd = detectFastVerifyCommand(changedPaths, root);
  let ran = false;
  let ok = true;
  let output = "";
  if (cmd) {
    const timeoutMs = /\b(?:gradle|gradlew)\b/i.test(cmd) ? 360_000 : 120_000;
    output = await runLockedCommand(cmd, root, { turbo: true, timeoutMs });
    ran = true;
    ok = !output.startsWith("Command failed:") && !output.startsWith("Rejected:");
  }
  const verifyUrl = opts?.verifyUrl || process.env.IRIS_VERIFY_URL || "";
  let screenshotPath: string | undefined;
  if (ok && verifyUrl && hasFrontendEdits(changedPaths)) {
    const uiRes = await runBrowserAction({ action: "verify_ui", url: verifyUrl }).catch(() => null);
    if (uiRes) {
      ran = true;
      const m = uiRes.match(/([A-Za-z]:\\[^\s]+\.png|\/[^\s]+\.png)/);
      if (m) screenshotPath = m[1];
      output = `${output}\n[verify_ui] ${uiRes}`.trim();
    }
  }
  return {
    ran,
    ok,
    command: cmd || (screenshotPath ? "verify_ui" : null),
    output,
    ...(screenshotPath ? { screenshotPath } : {}),
  };
}
