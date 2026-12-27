import { execLedgerTool } from "./pool-tools.js";
import type { ApprovalLevel } from "./approval-ladder.js";

const ALLOWED_CLI_LEDGER_TOOLS = new Set([
  "ledger_list",
  "ledger_audit",
  "ledger_save",
  "delegate_run",
  "review_worker",
]);

const [, , toolName, rawArgs] = process.argv;
if (!toolName) {
  console.error("Usage: ledger-cli <toolName> [jsonArgs]");
  process.exit(2);
}

if (toolName === "delegate_now") {
  console.error(
    "Unavailable on CLI fallback: delegate_now requires an active pool turn (live peer router).",
  );
  process.exit(3);
}

if (!ALLOWED_CLI_LEDGER_TOOLS.has(toolName)) {
  console.error(
    `Unknown or unsupported ledger tool "${toolName}". Allowed: ${[...ALLOWED_CLI_LEDGER_TOOLS].join(", ")}`,
  );
  process.exit(2);
}

let args: Record<string, unknown> = {};
if (rawArgs) {
  try {
    args = JSON.parse(rawArgs) as Record<string, unknown>;
  } catch (err) {
    console.error("Invalid JSON args:", err);
    process.exit(2);
  }
}

const rawApproval = process.env.IRIS_PM_APPROVAL;
const pmApproval: ApprovalLevel =
  rawApproval === "auto" || rawApproval === "ultra" || rawApproval === "turbo"
    ? rawApproval
    : "ask";

const out = await execLedgerTool(toolName, args, {
  pmApproval,
  callerBotId: process.env.IRIS_BOT_ID,
});
process.stdout.write(out + "\n");
