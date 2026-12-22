import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Auto-injected Project Toolchain Card (#62): builds a compact (<500 token) summary
 * of detected stacks, scripts, and git status so API pool models start with full context.
 */
export function buildProjectToolchainCard(cwd: string): string {
  if (!cwd || !existsSync(cwd)) return "";
  const stacks: string[] = [];
  const scripts: string[] = [];

  const pkgPath = join(cwd, "package.json");
  if (existsSync(pkgPath)) {
    stacks.push("Node/TS");
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
        packageManager?: string;
        scripts?: Record<string, string>;
      };
      const runner = pkg.packageManager?.startsWith("pnpm") ? "pnpm" : "npm run";
      const want = ["test", "lint", "typecheck", "build", "check"];
      for (const k of want) {
        if (pkg.scripts?.[k]) scripts.push(`${k}: ${runner} ${k}`);
      }
    } catch {
      // ignore invalid package.json
    }
  }
  if (existsSync(join(cwd, "pyproject.toml"))) {
    stacks.push("Python");
    scripts.push("python: uv run pytest / ruff check / mypy");
  }
  if (existsSync(join(cwd, "Cargo.toml"))) {
    stacks.push("Rust");
    scripts.push("rust: cargo test / cargo check");
  }
  if (existsSync(join(cwd, "go.mod"))) {
    stacks.push("Go");
    scripts.push("go: go test ./...");
  }

  const win = process.platform === "win32";
  const gradlew = win ? "gradlew.bat" : "./gradlew";
  const gradleCandidates = [
    ".",
    "android",
    "desktop",
    "compose",
    "examples/android",
    "examples/desktop/compose",
  ];
  for (const rel of gradleCandidates) {
    const dir = rel === "." ? cwd : join(cwd, rel);
    if (!existsSync(join(dir, win ? "gradlew.bat" : "gradlew")) && !existsSync(join(dir, "gradlew")))
      continue;
    const isAndroidApp =
      existsSync(join(dir, "app", "build.gradle.kts")) ||
      existsSync(join(dir, "app", "build.gradle"));
    const isComposeDesktop = existsSync(join(dir, "composeApp", "build.gradle.kts"));
    if (isAndroidApp && !stacks.includes("Android/Gradle")) stacks.push("Android/Gradle");
    else if (isComposeDesktop && !stacks.includes("Compose/Gradle")) stacks.push("Compose/Gradle");
    else if (!stacks.includes("Gradle")) stacks.push("Gradle");
    const task = isAndroidApp
      ? ":app:compileDebugKotlin --no-daemon"
      : isComposeDesktop
        ? ":composeApp:compileKotlin --no-daemon"
        : "compileKotlin --no-daemon";
    const cdPrefix =
      rel === "."
        ? ""
        : win
          ? `cd /d ${rel.replace(/\//g, "\\")} && `
          : `cd ${rel} && `;
    scripts.push(`${rel === "." ? "gradle" : rel}: ${cdPrefix}${gradlew} ${task}`);
  }

  for (const rel of ["src-tauri", "desktop/src-tauri", "examples/desktop/src-tauri"]) {
    const dir = join(cwd, rel);
    if (!existsSync(join(dir, "Cargo.toml"))) continue;
    if (!stacks.includes("Tauri/Rust")) stacks.push("Tauri/Rust");
    const cdPrefix = win ? `cd /d ${rel.replace(/\//g, "\\")} && ` : `cd ${rel} && `;
    scripts.push(`${rel}: ${cdPrefix}cargo check`);
  }
  for (const rel of ["web", "frontend", "examples/web"]) {
    const dir = join(cwd, rel);
    if (!existsSync(join(dir, "package.json"))) continue;
    if (!stacks.includes("Web/Node")) stacks.push("Web/Node");
    const cdPrefix = win ? `cd /d ${rel.replace(/\//g, "\\")} && ` : `cd ${rel} && `;
    scripts.push(`${rel}: ${cdPrefix}npm test`);
  }

  let gitShort = "";
  try {
    gitShort = execFileSync("git", ["status", "--short"], {
      cwd,
      encoding: "utf8",
      windowsHide: true,
      timeout: 2500,
    })
      .split(/\r?\n/)
      .slice(0, 12)
      .join("\n")
      .trim();
  } catch {
    gitShort = "";
  }

  if (stacks.length === 0 && !gitShort) return "";
  const parts = [`[Project Toolchain Card]`];
  if (stacks.length) parts.push(`Stacks: ${stacks.join(", ")}`);
  if (scripts.length) parts.push(`Checks: ${scripts.slice(0, 6).join(" | ")}`);
  if (gitShort) parts.push(`Git status:\n${gitShort}`);
  return parts.join("\n").slice(0, 1800);
}
