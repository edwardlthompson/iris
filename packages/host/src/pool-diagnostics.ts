import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function binPath(root: string, name: string): string | null {
  const ext = process.platform === "win32" ? ".cmd" : "";
  const candidate = join(resolve(root), "node_modules", ".bin", `${name}${ext}`);
  return existsSync(candidate) ? candidate : null;
}

function findNearestTsconfig(absPath: string, absRoot: string): string | null {
  let dir = dirname(absPath);
  while (dir.startsWith(absRoot)) {
    const cfg = join(dir, "tsconfig.json");
    if (existsSync(cfg)) return cfg;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** Fast post-edit syntax / bundle / typecheck diagnostics for JS and TS files. */
export async function runPostEditDiagnostics(
  relPath: string,
  absPath: string,
  root: string,
): Promise<string> {
  const absRoot = resolve(root);
  if (/\.(?:m?js)$/i.test(absPath)) {
    try {
      await execFileAsync(process.execPath, ["--check", absPath], {
        windowsHide: true,
        timeout: 3_000,
      });
    } catch (err) {
      const e = err as { stderr?: string; message?: string };
      return `\n⚠ Syntax check failed:\n${(e.stderr || e.message || String(err)).trim().slice(0, 500)}`;
    }
    if (relPath.replace(/\\/g, "/").startsWith("apps/phone/www/")) {
      const esbuild = binPath(absRoot, "esbuild");
      const bootEntry = join(absRoot, "apps/phone/www/boot.js");
      if (esbuild && existsSync(bootEntry)) {
        try {
          await execFileAsync(
            esbuild,
            [bootEntry, "--bundle", "--format=esm", "--platform=browser", "--log-level=error"],
            { cwd: absRoot, windowsHide: true, timeout: 8_000, maxBuffer: 4_000_000 },
          );
        } catch (err) {
          const e = err as { stderr?: string; message?: string };
          return `\n⚠ Bundle check failed (apps/phone/www):\n${(e.stderr || e.message || String(err)).trim().slice(0, 600)}`;
        }
      }
    }
    return "";
  }

  if (/\.(?:ts|tsx|mts|cts)$/i.test(absPath) && !/\.test\.ts$/i.test(absPath)) {
    const tsc = binPath(absRoot, "tsc");
    const cfg = findNearestTsconfig(absPath, absRoot);
    if (tsc && cfg) {
      try {
        await execFileAsync(tsc, ["--noEmit", "-p", cfg, "--pretty", "false"], {
          cwd: absRoot,
          windowsHide: true,
          timeout: 12_000,
          maxBuffer: 1_000_000,
        });
      } catch (err) {
        const e = err as { stdout?: string; stderr?: string };
        const allLines = `${e.stdout || ""}\n${e.stderr || ""}`
          .split(/\r?\n/)
          .filter((l) => l.includes("error TS"));
        const normRel = relPath.replace(/\\/g, "/");
        const relevant = allLines.filter((l) => l.replace(/\\/g, "/").includes(normRel));
        const shown = (relevant.length ? relevant : allLines).slice(0, 12);
        if (shown.length) return `\n⚠ TypeScript diagnostics:\n${shown.join("\n")}`;
      }
    }
  }
  return "";
}
