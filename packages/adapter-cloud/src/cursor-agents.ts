// Cursor Cloud Agents, legacy v0 API: POST /v0/agents to launch, GET /v0/agents/{id} to poll.
// Wire shapes are from the v0 reference as recalled; cursor.com redirected when re-checked, so verify before relying on them live.
import type {
  CloudCodingAdapter,
  CloudFetch,
  CloudLaunchRequest,
  CloudRunHandle,
  CloudRunState,
  CloudRunStatus,
} from "./types.js";
import { assertHandle, checkResponse, mapStatus, validateLaunchRequest } from "./types.js";

export interface CursorAdapterOptions {
  apiKey: string;
  fetch?: CloudFetch;
  baseUrl?: string;
}

const STATUS_MAP: Record<string, CloudRunState> = {
  CREATING: "running",
  RUNNING: "running",
  FINISHED: "finished",
  ERROR: "failed",
  EXPIRED: "failed",
  STOPPED: "stopped",
};

interface CursorAgentBody {
  id?: string;
  status?: string;
  summary?: string;
  target?: { url?: string; prUrl?: string };
}

export function createCursorCloudAdapter(opts: CursorAdapterOptions): CloudCodingAdapter {
  const doFetch: CloudFetch = opts.fetch ?? globalThis.fetch;
  const base = (opts.baseUrl ?? "https://api.cursor.com").replace(/\/$/, "");
  const auth = `Basic ${Buffer.from(`${opts.apiKey}:`).toString("base64")}`;

  return {
    vendor: "cursor",

    async launch(req: CloudLaunchRequest): Promise<CloudRunHandle> {
      validateLaunchRequest(req);
      const source: { repository: string; ref?: string } = { repository: req.repoUrl.trim() };
      if (req.ref) source.ref = req.ref;
      const body: Record<string, unknown> = { prompt: { text: req.prompt }, source };
      if (req.model) body.model = req.model;

      const res = await doFetch(`${base}/v0/agents`, {
        method: "POST",
        headers: { authorization: auth, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      checkResponse(res, "cursor");
      const json = (await res.json()) as CursorAgentBody;
      const handle: CloudRunHandle = { vendor: "cursor", id: String(json.id ?? "") };
      if (json.target?.url) handle.url = json.target.url;
      assertHandle(handle, "cursor");
      return handle;
    },

    async status(handle: CloudRunHandle): Promise<CloudRunStatus> {
      assertHandle(handle, "cursor");
      const res = await doFetch(`${base}/v0/agents/${encodeURIComponent(handle.id)}`, {
        method: "GET",
        headers: { authorization: auth },
      });
      checkResponse(res, "cursor");
      const json = (await res.json()) as CursorAgentBody;
      const status: CloudRunStatus = { state: mapStatus(STATUS_MAP, json.status) };
      if (json.summary) status.summary = json.summary;
      if (json.target?.prUrl) status.prUrl = json.target.prUrl;
      return status;
    },
  };
}
