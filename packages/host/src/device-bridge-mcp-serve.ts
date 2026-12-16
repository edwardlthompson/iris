// The stdio entry that Claude Code starts for the device_action tool on the Claude route. It is built to
// dist/device-bridge-mcp-serve.js. The run's folder comes from the MCP config (see device-bridge.ts).
import { serveDeviceBridgeMcp } from "./device-bridge-mcp.js";

serveDeviceBridgeMcp();
