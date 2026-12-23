import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import type * as tsTypes from "typescript";

const ts = createRequire(import.meta.url)("typescript") as typeof tsTypes;

const execFileAsync = promisify(execFile);

// Windows refuses to start .cmd shims through execFile (spawn EINVAL), so the
// JavaScript entry point of each package is run with this Node binary instead.
function jsEntry(root: string, pkg: string, bin: string): string | null {
  const candidate = join(resolve(root), "node_modules", pkg, "bin", bin);
  return existsSync(candidate) ? candidate : null;
}

/** Walks up from an edited file to the workspace root so nested subprojects (e.g. examples/web) find their own tsc. */
function findNearestJsEntry(
  absPath: string,
  absRoot: string,
  pkg: string,
  bin: string,
): string | null {
  let dir = dirname(absPath);
  const rootLow = absRoot.toLowerCase();
  while (dir.toLowerCase().startsWith(rootLow)) {
    const found = jsEntry(dir, pkg, bin);
    if (found) return found;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return jsEntry(absRoot, pkg, bin);
}

/** Pins real compiler error lines ahead of noisy warnings so truncation never hides the root error. */
export function prioritizeCompilerErrors(output: string, maxChars = 900): string {
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
  const errorRe =
    /(?:^|\s)(?:error(?:\[E\d+\])?:|fatal:|cannot find|unresolved\b|panicked at|undefined:)/i;
  const errorIdx = lines.reduce<number[]>((acc, line, i) => {
    if (errorRe.test(line)) acc.push(i);
    return acc;
  }, []);
  if (!errorIdx.length) return output.slice(0, maxChars);
  const picked = new Set<number>();
  for (const idx of errorIdx) {
    picked.add(idx);
    if (idx + 1 < lines.length && /^\s*(?:-->|\^|\|)/.test(lines[idx + 1]!)) picked.add(idx + 1);
    if (idx > 0 && /-->/.test(lines[idx - 1]!)) picked.add(idx - 1);
  }
  const ordered = [...picked].sort((a, b) => a - b).map((i) => lines[i]!);
  return ordered.join("\n").slice(0, maxChars);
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

// Parses the file without running it and without writing __pycache__.
const PY_PARSE =
  "import ast,sys; ast.parse(open(sys.argv[1], encoding='utf-8').read(), sys.argv[1])";

/** True for the file types that runPostEditDiagnostics can check. */
export function hasDiagnosticsCheck(absPath: string): boolean {
  return /\.(?:m?js|tsx?|mts|cts|py|rs|go)$/i.test(absPath);
}

/** The first Python on PATH runs the parse. No Python installed means no check, not an error. */
async function pythonSyntax(absPath: string): Promise<string> {
  for (const exe of ["python", "python3"]) {
    try {
      await execFileAsync(exe, ["-c", PY_PARSE, absPath], {
        windowsHide: true,
        timeout: 3_000,
      });
      return "";
    } catch (err) {
      const e = err as { stderr?: string; message?: string; code?: string | number };
      // ENOENT, or the Windows Store stub's exit code 9009: try the next name.
      if (e.code === "ENOENT" || e.code === 9009) continue;
      return `\n⚠ Python syntax check failed:\n${(e.stderr || e.message || String(err)).trim().slice(0, 500)}`;
    }
  }
  return "";
}

/** Runs tsc over one project. `finished` is false when the run was cut short or never started. */
async function runTsc(
  tsc: string,
  cfg: string,
  cwd: string,
): Promise<{ finished: boolean; listing: string; output: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [tsc, "--noEmit", "-p", cfg, "--pretty", "false", "--listFiles"],
      { cwd, windowsHide: true, timeout: 12_000, maxBuffer: 4_000_000 },
    );
    return { finished: true, listing: stdout, output: `${stdout}\n${stderr}` };
  } catch (err) {
    const e = err as {
      stdout?: string;
      stderr?: string;
      killed?: boolean;
      signal?: string | null;
      code?: unknown;
    };
    // A run stopped by the timeout, or one that never started (a string code such as ENOENT), proves nothing.
    if (e.killed || e.signal || typeof e.code === "string")
      return { finished: false, listing: "", output: "" };
    const stdout = e.stdout || "";
    return { finished: true, listing: stdout, output: `${stdout}\n${e.stderr || ""}` };
  }
}

/** True when tsc's --listFiles output names the file, which means a project type-checks it. */
function listsFile(listing: string, absPath: string): boolean {
  const want = resolve(absPath).replace(/\\/g, "/").toLowerCase();
  return listing
    .split(/\r?\n/)
    .some((line) => line.trim().replace(/\\/g, "/").toLowerCase() === want);
}

/** Fast post-edit syntax / bundle / typecheck diagnostics for JS, TS and Python files. */
export async function runPostEditDiagnostics(
  relPath: string,
  absPath: string,
  root: string,
): Promise<string> {
  const absRoot = resolve(root);
  if (/\.py$/i.test(absPath)) return pythonSyntax(absPath);
  if (/\.rs$/i.test(absPath)) {
    const manifest = join(dirname(absPath), "Cargo.toml");
    let cargoDir = dirname(absPath);
    while (cargoDir.startsWith(absRoot) && !existsSync(join(cargoDir, "Cargo.toml"))) {
      const parent = dirname(cargoDir);
      if (parent === cargoDir) break;
      cargoDir = parent;
    }
    if (!existsSync(join(cargoDir, "Cargo.toml")) && !existsSync(manifest)) return "";
    try {
      await execFileAsync("cargo", ["check", "--message-format=short"], {
        cwd: cargoDir,
        windowsHide: true,
        timeout: 20_000,
      });
      return "";
    } catch (err) {
      const e = err as { code?: string; stderr?: string; stdout?: string; killed?: boolean };
      if (typeof e.code === "string" || e.killed) return "";
      const out = `${e.stdout || ""}\n${e.stderr || ""}`.trim();
      return out ? `\n⚠ Cargo check failed:\n${prioritizeCompilerErrors(out, 900)}` : "";
    }
  }
  if (/\.go$/i.test(absPath)) {
    try {
      await execFileAsync("go", ["vet", "./..."], {
        cwd: dirname(absPath),
        windowsHide: true,
        timeout: 15_000,
      });
      return "";
    } catch (err) {
      const e = err as { code?: string; stderr?: string; stdout?: string; killed?: boolean };
      if (typeof e.code === "string" || e.killed) return "";
      const out = `${e.stdout || ""}\n${e.stderr || ""}`.trim();
      return out ? `\n⚠ go vet failed:\n${prioritizeCompilerErrors(out, 900)}` : "";
    }
  }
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
      const esbuild = jsEntry(absRoot, "esbuild", "esbuild");
      const bootEntry = join(absRoot, "apps/phone/www/boot.js");
      if (esbuild && existsSync(bootEntry)) {
        try {
          await execFileAsync(
            process.execPath,
            [
              esbuild,
              bootEntry,
              "--bundle",
              "--format=esm",
              "--platform=browser",
              "--log-level=error",
            ],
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

  if (/\.(?:ts|tsx|mts|cts)$/i.test(absPath)) {
    const isTestFile = /\.(?:test|spec)\.(?:ts|tsx|mts|cts)$/i.test(absPath);
    const tsc = findNearestJsEntry(absPath, absRoot, "typescript", "tsc");
    const cfg = findNearestTsconfig(absPath, absRoot);
    const tscCwd = cfg ? dirname(cfg) : absRoot;
    const normRel = relPath.replace(/\\/g, "/");
    if (isTestFile) {
      const src = readFileSync(absPath, "utf8");
      const transpiled = ts.transpileModule(src, {
        fileName: absPath,
        reportDiagnostics: true,
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      });
      const syntErrors = (transpiled.diagnostics ?? []).map((d) => {
        const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n");
        const ln =
          d.file && d.start !== undefined
            ? d.file.getLineAndCharacterOfPosition(d.start).line + 1
            : 1;
        return `${normRel}(${ln}): error TS${d.code}: ${msg}`;
      });
      if (syntErrors.length > 0)
        return `\n⚠ TypeScript test diagnostics:\n${syntErrors.slice(0, 10).join("\n")}`;
      if (!tsc || !cfg) return "";
      const run = await runTsc(tsc, cfg, tscCwd);
      if (!run.finished || !listsFile(run.listing, absPath)) return "";
      const lines = run.output
        .split(/\r?\n/)
        .filter((l) => l.includes("error TS") && l.replace(/\\/g, "/").includes(normRel));
      return lines.length ? `\n⚠ TypeScript diagnostics:\n${lines.slice(0, 12).join("\n")}` : "";
    }
    // Each skip says so, so a clean result is never mistaken for a checked file.
    if (!tsc) return "\n⚠ TypeScript check skipped: TypeScript is not installed in this repo.";
    if (!cfg) return `\n⚠ TypeScript check skipped: no tsconfig.json above ${normRel}.`;
    const run = await runTsc(tsc, cfg, tscCwd);
    if (!run.finished) return `\n⚠ TypeScript check did not finish for ${normRel}.`;
    if (!listsFile(run.listing, absPath)) {
      const nearest = relative(absRoot, cfg).replace(/\\/g, "/");
      return `\n⚠ TypeScript check skipped: no tsconfig project lists ${normRel} (nearest: ${nearest}).`;
    }
    const lines = run.output.split(/\r?\n/).filter((l) => l.includes("error TS"));
    const relevant = lines.filter((l) => l.replace(/\\/g, "/").includes(normRel));
    const shown = (relevant.length ? relevant : lines).slice(0, 12);
    if (shown.length) return `\n⚠ TypeScript diagnostics:\n${shown.join("\n")}`;
  }
  return "";
}
