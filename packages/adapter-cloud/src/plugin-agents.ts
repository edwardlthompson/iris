// Optional plug-in cloud coding adapters (BUILD_PLAN #118, RL-1: G-004, G-005, G-006, G-007, G-010).
// Pure HTTP with injectable fetch and zero vendor SDKs so any subscribed end user can plug them in.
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

export type CloudPluginVendor = "copilot" | "codex" | "devin" | "jules" | "openhands";

export interface CloudPluginCatalogEntry {
  id: CloudPluginVendor;
  label: string;
  gapId: string;
  envKey: string;
  extraEnvKey?: string;
  extraLabel?: string;
  defaultBaseUrl: string;
  docsNote: string;
}

export const CLOUD_PLUGIN_CATALOG: readonly CloudPluginCatalogEntry[] = [
  {
    id: "copilot",
    label: "GitHub Copilot Cloud Agent",
    gapId: "G-004",
    envKey: "GITHUB_TOKEN",
    defaultBaseUrl: "https://api.github.com",
    docsNote: "Opens a GitHub issue assigned to copilot-swe-agent and polls issue/PR state.",
  },
  {
    id: "codex",
    label: "OpenAI Codex Cloud Tasks",
    gapId: "G-005",
    envKey: "CODEX_API_KEY",
    extraEnvKey: "CODEX_API_BASE",
    extraLabel: "Custom Base URL (optional)",
    defaultBaseUrl: "https://api.openai.com",
    docsNote:
      "Submits a remote task via Codex REST API (configurable base URL for previews/proxies).",
  },
  {
    id: "devin",
    label: "Devin Cloud API",
    gapId: "G-006",
    envKey: "DEVIN_API_KEY",
    defaultBaseUrl: "https://api.devin.ai",
    docsNote: "Starts and polls Devin v1 cloud sessions.",
  },
  {
    id: "jules",
    label: "Google Jules Async Agent",
    gapId: "G-007",
    envKey: "JULES_API_KEY",
    defaultBaseUrl: "https://jules.googleapis.com",
    docsNote: "Creates and polls Jules v1alpha async coding sessions.",
  },
  {
    id: "openhands",
    label: "OpenHands / Modal / Daytona Cloud",
    gapId: "G-010",
    envKey: "OPENHANDS_API_KEY",
    extraEnvKey: "OPENHANDS_API_URL",
    extraLabel: "Server Base URL",
    defaultBaseUrl: "https://app.all-hands.dev",
    docsNote:
      "Connects to OpenHands Cloud or any self-hosted OpenHands / Modal / Daytona endpoint.",
  },
];

function parseGitHubRepoPath(repoUrl: string): { owner: string; repo: string } {
  const m = repoUrl
    .trim()
    .match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  if (!m) throw new CloudValidationError("repoUrl must be a github.com repository URL");
  return { owner: m[1]!, repo: m[2]! };
}

function makePluginAdapter(opts: {
  vendor: CloudPluginVendor;
  launch: (req: CloudLaunchRequest) => Promise<CloudRunHandle>;
  status: (handle: CloudRunHandle) => Promise<CloudRunStatus>;
}): CloudCodingAdapter {
  return {
    vendor: opts.vendor,
    launch: opts.launch,
    status: opts.status,
  };
}

export function createGitHubCopilotCloudAdapter(opts: {
  token: string;
  fetch?: CloudFetch;
  baseUrl?: string;
}): CloudCodingAdapter {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const base = (opts.baseUrl ?? "https://api.github.com").replace(/\/$/, "");
  if (!opts.token.trim()) throw new CloudValidationError("GitHub token is empty");
  const headers = {
    authorization: `Bearer ${opts.token.trim()}`,
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
  };
  return makePluginAdapter({
    vendor: "copilot",
    async launch(req) {
      validateLaunchRequest(req);
      const { owner, repo } = parseGitHubRepoPath(req.repoUrl);
      const res = await doFetch(`${base}/repos/${owner}/${repo}/issues`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          title: req.prompt.trim().slice(0, 120),
          body: req.prompt,
          assignees: ["copilot-swe-agent"],
        }),
      });
      checkResponse(res, "copilot");
      const json = (await res.json()) as { number?: number; html_url?: string };
      const handle: CloudRunHandle = {
        vendor: "copilot",
        id: json.number ? `${owner}/${repo}#${json.number}` : "",
        ...(json.html_url ? { url: json.html_url } : {}),
      };
      assertHandle(handle, "copilot");
      return handle;
    },
    async status(handle) {
      assertHandle(handle, "copilot");
      const m = handle.id.match(/^([^/]+)\/([^#]+)#(\d+)$/);
      if (!m) throw new CloudValidationError("Invalid copilot issue handle");
      const res = await doFetch(`${base}/repos/${m[1]}/${m[2]}/issues/${m[3]}`, { headers });
      checkResponse(res, "copilot");
      const json = (await res.json()) as {
        state?: string;
        body?: string;
        pull_request?: { html_url?: string };
      };
      const table: Record<string, CloudRunState> = { open: "running", closed: "finished" };
      return {
        state: mapStatus(table, json.state),
        ...(json.body ? { summary: json.body.slice(0, 500) } : {}),
        ...(json.pull_request?.html_url ? { prUrl: json.pull_request.html_url } : {}),
      };
    },
  });
}

export function createCodexCloudAdapter(opts: {
  apiKey: string;
  fetch?: CloudFetch;
  baseUrl?: string;
}): CloudCodingAdapter {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const base = (opts.baseUrl ?? "https://api.openai.com").replace(/\/$/, "");
  if (!opts.apiKey.trim()) throw new CloudValidationError("Codex API key is empty");
  const headers = { authorization: `Bearer ${opts.apiKey.trim()}` };
  return makePluginAdapter({
    vendor: "codex",
    async launch(req) {
      validateLaunchRequest(req);
      const res = await doFetch(`${base}/v1/codex/tasks`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          prompt: req.prompt,
          repository: req.repoUrl.trim(),
          ...(req.ref ? { ref: req.ref } : {}),
          ...(req.model ? { model: req.model } : {}),
        }),
      });
      checkResponse(res, "codex");
      const json = (await res.json()) as { id?: string; url?: string };
      const handle: CloudRunHandle = {
        vendor: "codex",
        id: String(json.id ?? ""),
        ...(json.url ? { url: json.url } : {}),
      };
      assertHandle(handle, "codex");
      return handle;
    },
    async status(handle) {
      assertHandle(handle, "codex");
      const res = await doFetch(`${base}/v1/codex/tasks/${encodeURIComponent(handle.id)}`, {
        headers,
      });
      checkResponse(res, "codex");
      const json = (await res.json()) as { status?: string; summary?: string; pr_url?: string };
      const table: Record<string, CloudRunState> = {
        queued: "running",
        running: "running",
        completed: "finished",
        failed: "failed",
        cancelled: "stopped",
      };
      return {
        state: mapStatus(table, json.status),
        ...(json.summary ? { summary: json.summary } : {}),
        ...(json.pr_url ? { prUrl: json.pr_url } : {}),
      };
    },
  });
}

export function createDevinCloudAdapter(opts: {
  apiKey: string;
  fetch?: CloudFetch;
  baseUrl?: string;
}): CloudCodingAdapter {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const base = (opts.baseUrl ?? "https://api.devin.ai").replace(/\/$/, "");
  if (!opts.apiKey.trim()) throw new CloudValidationError("Devin API key is empty");
  const headers = { authorization: `Bearer ${opts.apiKey.trim()}` };
  return makePluginAdapter({
    vendor: "devin",
    async launch(req) {
      validateLaunchRequest(req);
      const res = await doFetch(`${base}/v1/sessions`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          prompt: `Repository: ${req.repoUrl.trim()}${req.ref ? ` (ref ${req.ref})` : ""}\n\n${req.prompt}`,
        }),
      });
      checkResponse(res, "devin");
      const json = (await res.json()) as { session_id?: string; url?: string };
      const handle: CloudRunHandle = {
        vendor: "devin",
        id: String(json.session_id ?? ""),
        ...(json.url ? { url: json.url } : {}),
      };
      assertHandle(handle, "devin");
      return handle;
    },
    async status(handle) {
      assertHandle(handle, "devin");
      const res = await doFetch(`${base}/v1/sessions/${encodeURIComponent(handle.id)}`, {
        headers,
      });
      checkResponse(res, "devin");
      const json = (await res.json()) as {
        status_enum?: string;
        structured_output?: { summary?: string };
        pull_request?: { url?: string };
      };
      const table: Record<string, CloudRunState> = {
        working: "running",
        blocked: "idle",
        finished: "finished",
        stopped: "stopped",
        expired: "failed",
      };
      return {
        state: mapStatus(table, json.status_enum),
        ...(json.structured_output?.summary ? { summary: json.structured_output.summary } : {}),
        ...(json.pull_request?.url ? { prUrl: json.pull_request.url } : {}),
      };
    },
  });
}

export function createJulesCloudAdapter(opts: {
  apiKey: string;
  fetch?: CloudFetch;
  baseUrl?: string;
}): CloudCodingAdapter {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const base = (opts.baseUrl ?? "https://jules.googleapis.com").replace(/\/$/, "");
  if (!opts.apiKey.trim()) throw new CloudValidationError("Jules API key is empty");
  const headers = { "x-goog-api-key": opts.apiKey.trim() };
  return makePluginAdapter({
    vendor: "jules",
    async launch(req) {
      validateLaunchRequest(req);
      const { owner, repo } = parseGitHubRepoPath(req.repoUrl);
      const res = await doFetch(`${base}/v1alpha/sessions`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          prompt: req.prompt,
          sourceContext: {
            source: `sources/github/${owner}/${repo}`,
            githubRepoContext: { startingBranch: req.ref || "main" },
          },
        }),
      });
      checkResponse(res, "jules");
      const json = (await res.json()) as { name?: string; id?: string; url?: string };
      const id = String(json.id ?? json.name?.split("/").pop() ?? "");
      const handle: CloudRunHandle = {
        vendor: "jules",
        id,
        ...(json.url ? { url: json.url } : {}),
      };
      assertHandle(handle, "jules");
      return handle;
    },
    async status(handle) {
      assertHandle(handle, "jules");
      const res = await doFetch(`${base}/v1alpha/sessions/${encodeURIComponent(handle.id)}`, {
        headers,
      });
      checkResponse(res, "jules");
      const json = (await res.json()) as {
        state?: string;
        outputs?: Array<{ pullRequest?: { url?: string } }>;
      };
      const table: Record<string, CloudRunState> = {
        QUEUED: "running",
        PLANNING: "running",
        IN_PROGRESS: "running",
        AWAITING_USER_FEEDBACK: "idle",
        COMPLETED: "finished",
        FAILED: "failed",
      };
      const prUrl = json.outputs?.find((o) => o.pullRequest?.url)?.pullRequest?.url;
      return {
        state: mapStatus(table, json.state),
        ...(prUrl ? { prUrl } : {}),
      };
    },
  });
}

export function createOpenHandsCloudAdapter(opts: {
  apiKey: string;
  fetch?: CloudFetch;
  baseUrl?: string;
}): CloudCodingAdapter {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const base = (opts.baseUrl ?? "https://app.all-hands.dev").replace(/\/$/, "");
  if (!opts.apiKey.trim()) throw new CloudValidationError("OpenHands API key is empty");
  const headers = { authorization: `Bearer ${opts.apiKey.trim()}` };
  return makePluginAdapter({
    vendor: "openhands",
    async launch(req) {
      validateLaunchRequest(req);
      const res = await doFetch(`${base}/api/conversations`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          initial_user_msg: req.prompt,
          selected_repository: req.repoUrl.trim(),
          ...(req.ref ? { selected_branch: req.ref } : {}),
        }),
      });
      checkResponse(res, "openhands");
      const json = (await res.json()) as { conversation_id?: string; url?: string };
      const handle: CloudRunHandle = {
        vendor: "openhands",
        id: String(json.conversation_id ?? ""),
        ...(json.url ? { url: json.url } : {}),
      };
      assertHandle(handle, "openhands");
      return handle;
    },
    async status(handle) {
      assertHandle(handle, "openhands");
      const res = await doFetch(`${base}/api/conversations/${encodeURIComponent(handle.id)}`, {
        headers,
      });
      checkResponse(res, "openhands");
      const json = (await res.json()) as { status?: string; last_agent_message?: string };
      const table: Record<string, CloudRunState> = {
        STARTING: "running",
        RUNNING: "running",
        STOPPED: "stopped",
        FINISHED: "finished",
        ERROR: "failed",
      };
      return {
        state: mapStatus(table, json.status),
        ...(json.last_agent_message ? { summary: json.last_agent_message } : {}),
      };
    },
  });
}
