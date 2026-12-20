// Antigravity agent through the Gemini API interactions endpoint (preview): POST /v1beta/interactions starts a run with a
// repository source, and GET /v1beta/interactions/{id} polls it. Wire shapes are from the preview docs as read on
// 2026-12-12 (ai.google.dev now redirects to aistudio.google.com/docs). The pages disagree on how a repo is cloned, so
// this follows the environment sources form. Not checked against a live key (BUILD_PLAN #25, DECISIONS CM-10).
import type {
  CloudCodingAdapter,
  CloudFetch,
  CloudLaunchRequest,
  CloudRunHandle,
  CloudRunState,
  CloudRunStatus,
} from "./types.js";
import {
  CloudValidationError,
  assertHandle,
  checkResponse,
  mapStatus,
  validateLaunchRequest,
} from "./types.js";

export interface AntigravityAdapterOptions {
  apiKey: string;
  fetch?: CloudFetch;
  baseUrl?: string;
  /** The Antigravity agent id (default: the preview agent), or a managed agent id. */
  agent?: string;
}

const DEFAULT_BASE = "https://generativelanguage.googleapis.com";
const DEFAULT_AGENT = "antigravity-preview-09-2026";
const WORKSPACE_TARGET = "/workspace/repo";

const STATUS_MAP: Record<string, CloudRunState> = {
  in_progress: "running",
  // The run waits for a function_result input, so it is idle until the caller answers.
  requires_action: "idle",
  completed: "finished",
  failed: "failed",
  // Documented as the token budget being reached (not verified live), so the run stopped short without failing.
  incomplete: "stopped",
};

interface InteractionBody {
  id?: string;
  status?: string;
  output_text?: string;
}

export function createAntigravityAdapter(opts: AntigravityAdapterOptions): CloudCodingAdapter {
  const doFetch: CloudFetch = opts.fetch ?? globalThis.fetch;
  const base = (opts.baseUrl ?? DEFAULT_BASE).replace(/\/$/, "");
  const agent = opts.agent ?? DEFAULT_AGENT;

  return {
    vendor: "antigravity",

    async launch(req: CloudLaunchRequest): Promise<CloudRunHandle> {
      validateLaunchRequest(req);
      if (req.ref) {
        // The documented repository source has no ref field. Refuse rather than send a field the API may reject.
        throw new CloudValidationError(
          "Antigravity repository sources take no ref; name the branch in the prompt",
        );
      }
      const body: Record<string, unknown> = {
        agent,
        input: req.prompt,
        environment: {
          type: "remote",
          sources: [{ type: "repository", source: req.repoUrl.trim(), target: WORKSPACE_TARGET }],
        },
      };
      if (req.model) body.agent_config = { model: req.model };

      const res = await doFetch(`${base}/v1beta/interactions`, {
        method: "POST",
        headers: { "x-goog-api-key": opts.apiKey, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      checkResponse(res, "antigravity");
      const json = (await res.json()) as InteractionBody;
      const handle: CloudRunHandle = { vendor: "antigravity", id: String(json.id ?? "") };
      assertHandle(handle, "antigravity");
      return handle;
    },

    async status(handle: CloudRunHandle): Promise<CloudRunStatus> {
      assertHandle(handle, "antigravity");
      const res = await doFetch(`${base}/v1beta/interactions/${encodeURIComponent(handle.id)}`, {
        method: "GET",
        headers: { "x-goog-api-key": opts.apiKey },
      });
      checkResponse(res, "antigravity");
      const json = (await res.json()) as InteractionBody;
      const status: CloudRunStatus = { state: mapStatus(STATUS_MAP, json.status) };
      if (json.output_text) status.summary = json.output_text;
      return status;
    },
  };
}
