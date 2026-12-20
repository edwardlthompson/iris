// Type-check every project in the root tsconfig references, and write nothing.
// `tsc -b` emits JavaScript into each project's outDir. That overwrote the host's bundled entry on 2026-12-12.
// `tsc --noEmit -p <project>` checks the same sources and leaves dist alone.
// Pass --list to print the projects without checking them.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rootConfig = JSON.parse(readFileSync(join(root, "tsconfig.json"), "utf8"));
const projects = rootConfig.references.map((ref) => `${ref.path.replace(/^\.\//, "")}/tsconfig.json`);

if (process.argv.includes("--list")) {
  for (const project of projects) console.log(project);
  process.exit(0);
}

const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
let failed = 0;
for (const project of projects) {
  const result = spawnSync(process.execPath, [tsc, "--noEmit", "-p", project], { cwd: root, stdio: "inherit" });
  if (result.status !== 0) {
    failed += 1;
    console.error(`typecheck failed: ${project}`);
  }
}
if (failed > 0) {
  console.error(`${failed} of ${projects.length} projects failed typecheck`);
  process.exit(1);
}
console.log(`typecheck ok: ${projects.length} projects, nothing emitted`);
