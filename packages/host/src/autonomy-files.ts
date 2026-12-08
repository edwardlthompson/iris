import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ALLOWED_FILES = new Set(["HEARTBEAT.md", "SOUL.md", "USER.md"]);

function irisDir(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

export function readAutonomyFiles(dir = irisDir()): {
  heartbeat: string;
  soul: string;
  user: string;
} {
  const read = (name: string) => {
    const p = join(dir, name);
    return existsSync(p) ? readFileSync(p, "utf8") : "";
  };
  return {
    heartbeat: read("HEARTBEAT.md"),
    soul: read("SOUL.md"),
    user: read("USER.md"),
  };
}

export function saveAutonomyFile(
  file: string,
  content: string,
  dir = irisDir(),
): { ok: boolean; error?: string } {
  if (!ALLOWED_FILES.has(file)) {
    return { ok: false, error: `Unsupported profile file: ${file}` };
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), String(content ?? ""), "utf8");
  return { ok: true };
}
