/**
 * The host side of device_action for the Claude route. Each Claude run gets its own folder. The MCP server
 * that Claude starts writes a request file there, and this bridge answers it through the same
 * requestNodeAction path the pool uses. Every request passes parseDeviceRequest first.
 */
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type DeviceInput, parseDeviceRequest } from "./device-bridge-core.js";

export { type DeviceInput, parseDeviceRequest } from "./device-bridge-core.js";

/** The tool name Claude Code gives device_action: mcp__<server>__<tool>. */
export const DEVICE_TOOL_NAME = "mcp__iris_device__device_action";

export type DeviceResult = { ok: boolean; data?: string | undefined; error?: string | undefined };
export type DeviceDispatch = (input: DeviceInput) => Promise<DeviceResult>;

/** Only plain request names are answered. The id is a file-name part, so letters, digits and dashes only. */
const REQUEST_FILE = /^req-([A-Za-z0-9-]{1,64})\.json$/;

/** Answers request files in `dir` until stopped. */
export function startDeviceBridge(
  dir: string,
  dispatch: DeviceDispatch,
  pollMs = 100,
): { stop: () => void } {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const handled = new Set<string>();

  // Never throws: a failure here must not take the host down, so each request answers or drops quietly.
  const answer = async (name: string, id: string): Promise<void> => {
    try {
      const path = join(dir, name);
      let raw: unknown = null;
      try {
        raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
      } catch {
        raw = null;
      }
      try {
        unlinkSync(path);
      } catch {
        // Already gone.
      }
      const parsed = parseDeviceRequest(raw);
      let result: DeviceResult;
      if (!parsed.ok) {
        result = { ok: false, error: parsed.error };
      } else {
        try {
          result = await dispatch(parsed.input);
        } catch (err) {
          result = { ok: false, error: `Device action failed: ${errorText(err)}` };
        }
      }
      if (stopped) return;
      const tmp = join(dir, `res-${id}.tmp`);
      writeFileSync(tmp, JSON.stringify(result));
      renameSync(tmp, join(dir, `res-${id}.json`));
    } catch {
      // The run folder was removed, or the answer could not be written. The MCP server times out.
    }
  };

  const tick = (): void => {
    if (stopped) return;
    let names: string[] = [];
    try {
      names = readdirSync(dir);
    } catch {
      names = [];
    }
    for (const name of names) {
      const id = REQUEST_FILE.exec(name)?.[1];
      if (!id || handled.has(name)) continue;
      handled.add(name);
      void answer(name, id);
    }
    timer = setTimeout(tick, pollMs);
  };
  timer = setTimeout(tick, pollMs);

  return {
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}

export type RunDeviceBridge = {
  /** The folder the MCP server and the bridge share for this run. */
  dir: string;
  /** The `--mcp-config` file for the Claude run. */
  mcpConfig: string;
  /** The `--allowedTools` list for the run: device_action only. */
  allowedTools: string[];
  /** Stops answering and removes the folder. Call it when the run ends. */
  stop: () => void;
};

/**
 * Starts the bridge for one Claude run. Writes the MCP config that starts the device MCP server for this
 * run, and removes the folder when the run ends.
 */
export function startRunDeviceBridge(
  opts: { stateDir?: string | undefined; dispatch: DeviceDispatch },
  pollMs = 100,
): RunDeviceBridge {
  const base = join(
    opts.stateDir || process.env.IRIS_HOME || join(homedir(), ".iris"),
    "device-bridge",
  );
  const dir = join(base, randomUUID());
  mkdirSync(dir, { recursive: true });
  const serve = join(dirname(fileURLToPath(import.meta.url)), "device-bridge-mcp-serve.js");
  const mcpConfig = join(dir, "mcp.json");
  writeFileSync(
    mcpConfig,
    JSON.stringify({
      mcpServers: {
        iris_device: {
          type: "stdio",
          command: process.execPath,
          args: [serve],
          env: { IRIS_DEVICE_BRIDGE_DIR: dir },
        },
      },
    }),
  );
  const bridge = startDeviceBridge(dir, opts.dispatch, pollMs);
  return {
    dir,
    mcpConfig,
    allowedTools: [DEVICE_TOOL_NAME],
    stop: () => {
      bridge.stop();
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      } catch {
        // Best effort. The folder holds only this run's request and answer files.
      }
    },
  };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
