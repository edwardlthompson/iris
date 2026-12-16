import { runConnectorTool } from "./connectors/tools.js";

const [, , toolName, rawArgs] = process.argv;
if (!toolName) {
  console.error("Usage: connector-cli <toolName> [jsonArgs]");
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

const out = await runConnectorTool(toolName, args);
process.stdout.write(out + "\n");
