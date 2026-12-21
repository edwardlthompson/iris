import { runConnectorTool } from "./connectors/tools.js";

const WRITE_TOOLS = new Set([
  "github_comment",
  "github_pr_create",
  "calendar_add_event",
  "linear_create_issue",
  "notion_create_page",
  "slack_post_message",
]);

const [, , toolName, rawArgs] = process.argv;
if (!toolName) {
  console.error("Usage: connector-cli <toolName> [jsonArgs]");
  process.exit(2);
}

if (WRITE_TOOLS.has(toolName) && process.env.IRIS_CONNECTOR_APPROVED !== "1") {
  console.error(
    `Refused: "${toolName}" modifies external state and requires owner approval (IRIS_CONNECTOR_APPROVED=1).`,
  );
  process.exit(3);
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

const out = await runConnectorTool(toolName, args);
process.stdout.write(out + "\n");
