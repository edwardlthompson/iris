#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import {
  latestFailureFile,
  promptFailureLogFile,
  readRecentPromptFailures,
} from "./prompt-failure-log.js";

const argv = process.argv.slice(2);
const limitIdx = argv.indexOf("--limit");
const limit =
  limitIdx >= 0 && Number.isFinite(Number(argv[limitIdx + 1]))
    ? Math.max(1, Math.min(100, Number(argv[limitIdx + 1])))
    : 15;

if (argv.includes("--path")) {
  console.log(latestFailureFile());
  console.log(promptFailureLogFile());
} else if (argv.includes("--json")) {
  console.log(
    JSON.stringify(
      {
        latestPath: latestFailureFile(),
        logPath: promptFailureLogFile(),
        failures: readRecentPromptFailures(limit),
      },
      null,
      2,
    ),
  );
} else if (argv.includes("--list")) {
  const rows = readRecentPromptFailures(limit);
  if (rows.length === 0) {
    console.log(`No recorded prompt failures yet (${promptFailureLogFile()}).`);
  } else {
    for (const r of rows) {
      const msg = (r.error || r.reply || "").replace(/\s+/g, " ").slice(0, 120);
      console.log(
        `${r.ts}  [${r.category}]  ${r.source}/${r.leg}  ${r.model || "-"}  ${r.steps.length}s  — ${msg}`,
      );
    }
    console.log(
      `\nLatest report: ${latestFailureFile()}\nFull JSONL:    ${promptFailureLogFile()}`,
    );
  }
} else {
  const latest = latestFailureFile();
  if (!existsSync(latest)) {
    console.log(`No prompt failures recorded yet.\nJSONL path: ${promptFailureLogFile()}`);
  } else {
    console.log(readFileSync(latest, "utf8"));
  }
}
