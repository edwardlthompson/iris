/**
 * Idempotently restores missing default keys (preset, leg, approval) in ~/.iris/ui-prefs.json
 * while preserving any existing user choices such as disabledTiers or model.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const file = process.argv[2] || join(process.env.IRIS_HOME || join(homedir(), ".iris"), "ui-prefs.json");
let current = {};
if (existsSync(file)) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) current = parsed;
  } catch {
    console.error(`Refusing to overwrite invalid JSON at ${file}`);
    process.exit(1);
  }
}

const defaults = {
  preset: "auto",
  leg: "auto",
  approval: "auto",
};

const next = { ...defaults, ...current };
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, JSON.stringify(next), "utf8");
console.log(`ui-prefs.json ready at ${file}:`, JSON.stringify(next));
