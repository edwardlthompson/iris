// One-off diagnostic: read the live /api/oauth/usage body shape so we can tell whether
// `utilization` is 0..100 percent or a 0..1 fraction. Prints numeric field names and
// values only — never the token. Run: node scripts/claude-usage-probe.mjs
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const creds = join(homedir(), ".claude", ".credentials.json");
if (!existsSync(creds)) {
  console.log("no credentials file at ~/.claude/.credentials.json");
  process.exit(1);
}
const token = JSON.parse(readFileSync(creds, "utf8"))?.claudeAiOauth?.accessToken ?? "";
if (!token) {
  console.log("no accessToken in credentials file");
  process.exit(1);
}

const res = await fetch("https://api.anthropic.com/api/oauth/usage", {
  headers: {
    Authorization: `Bearer ${token}`,
    "anthropic-beta": "oauth-2025-04-20",
    "User-Agent": "claude-code/2.1.0",
    Accept: "application/json",
  },
  signal: AbortSignal.timeout(8_000),
});
console.log(`HTTP ${res.status}`);
const body = await res.json().catch(() => null);
if (!body || typeof body !== "object") {
  console.log("non-JSON body");
  process.exit(1);
}

const nums = (v, path) => {
  if (typeof v === "number") console.log(`${path} = ${v}`);
  else if (Array.isArray(v)) v.forEach((x, i) => nums(x, `${path}[${i}]`));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) nums(x, path ? `${path}.${k}` : k);
};
nums(body, "");

const fh = body.five_hour?.utilization;
const sd = body.seven_day?.utilization;
const ls = (body.limits ?? []).find((l) => l?.group === "session")?.percent;
const lw = (body.limits ?? []).find((l) => l?.group === "weekly")?.percent;
console.log(`scale check: five_hour.utilization=${fh} vs limits session percent=${ls}`);
console.log(`scale check: seven_day.utilization=${sd} vs limits weekly percent=${lw}`);
