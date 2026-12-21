// Claude Managed Agents sessions: POST /v1/sessions to start, GET /v1/sessions/{id} to poll.
// Needs an agent and an environment created beforehand. The repo is named in the first message,
// because the `resources` shape for mounting a repo is not confirmed yet.
import type {
  CloudCodingAdapter,
  CloudFetch,
  CloudLaunchRequest,
  CloudRunHandle,
  CloudRunState,
  CloudRunStatus,
} from "./types.js";
import {
  assertHandle,
  checkResponse,
  mapStatus,
  validateLaunchRequest,
  CloudValidationError,
} from "./types.js";

export const CLAUDE_BETA_HEADER = "managed-agents-2026-04-01";
const API_VERSION = "2023-06-01";

export interface ClaudeAdapterOptions {
  apiKey: string;
  agentId: string;
  environmentId: string;
  fetch?: CloudFetch;
  baseUrl?: string;
}

const STATUS_MAP: Record<string, CloudRunState> = {
  rescheduling: "running",
  running: "running",
  idle: "idle",
  terminated: "stopped",
};

interface SessionBody {
  id?: string;
  status?: string;
}

export function createClaudeSessionsAdapter(opts: ClaudeAdapterOptions): CloudCodingAdapter {
  if (opts.agentId.trim().length === 0) throw new CloudValidationError("agentId is empty");
  if (opts.environmentId.trim().length === 0)
    throw new CloudValidationError("environmentId is empty");

  const doFetch: CloudFetch = opts.fetch ?? globalThis.fetch;
  const base = (opts.baseUrl ?? "https://api.anthropic.com").replace(/\/$/, "");
  const headers = {
    "x-api-key": opts.apiKey,
    "anthropic-version": API_VERSION,
    "anthropic-beta": CLAUDE_BETA_HEADER,
  };

  return {
    vendor: "claude",

    async launch(req: CloudLaunchRequest): Promise<CloudRunHandle> {
      validateLaunchRequest(req);
      const ref = req.ref ? ` at ref ${req.ref}` : "";
      const text = `Repository: ${req.repoUrl.trim()}${ref}\n\n${req.prompt}`;
      const body = {
        agent: opts.agentId,
        environment_id: opts.environmentId,
        title: req.prompt.trim().slice(0, 80),
        initial_events: [{ type: "user.message", content: [{ type: "text", text }] }],
      };

      const res = await doFetch(`${base}/v1/sessions`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      checkResponse(res, "claude");
      const json = (await res.json()) as SessionBody;
      const handle: CloudRunHandle = { vendor: "claude", id: String(json.id ?? "") };
      assertHandle(handle, "claude");
      return handle;
    },

    async status(handle: CloudRunHandle): Promise<CloudRunStatus> {
      assertHandle(handle, "claude");
      const res = await doFetch(`${base}/v1/sessions/${encodeURIComponent(handle.id)}`, {
        method: "GET",
        headers,
      });
      checkResponse(res, "claude");
      const json = (await res.json()) as SessionBody;
      return { state: mapStatus(STATUS_MAP, json.status) };
    },

    async readEvents(handle: CloudRunHandle): Promise<string[]> {
      assertHandle(handle, "claude");
      const res = await doFetch(`${base}/v1/sessions/${encodeURIComponent(handle.id)}/events`, {
        method: "GET",
        headers,
      });
      checkResponse(res, "claude");
      const json = (await res.json()) as {
        data?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
      };
      const lines: string[] = [];
      for (const evt of json.data ?? []) {
        const text = (evt.content ?? [])
          .filter((c) => c.type === "text" && typeof c.text === "string" && c.text.trim())
          .map((c) => c.text!.trim())
          .join("\n");
        if (text) lines.push(text);
      }
      return lines;
    },
  };
}
