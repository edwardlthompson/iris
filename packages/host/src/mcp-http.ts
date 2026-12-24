import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { jsonObject, readStateFile } from "./state-file.js";

export type McpToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

export type RegisteredMcpTool = {
  server: string;
  name: string;
  description: string;
  annotations: McpToolAnnotations;
};

export type ConnectorTemplate = {
  id: "gmail" | "calendar" | "drive" | "slack" | "notion" | "linear";
  name: string;
  authUrl: string;
  tokenUrl: string;
  scopes: string[];
  mcpEndpoint: string;
};

export const CONNECTOR_TEMPLATES: Record<ConnectorTemplate["id"], ConnectorTemplate> = {
  gmail: {
    id: "gmail",
    name: "Gmail",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
    mcpEndpoint: "https://gmail.googleapis.com/mcp",
  },
  calendar: {
    id: "calendar",
    name: "Google Calendar",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
    mcpEndpoint: "https://www.googleapis.com/calendar/mcp",
  },
  drive: {
    id: "drive",
    name: "Google Drive",
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
    mcpEndpoint: "https://www.googleapis.com/drive/mcp",
  },
  slack: {
    id: "slack",
    name: "Slack",
    authUrl: "https://slack.com/oauth/v2/authorize",
    tokenUrl: "https://slack.com/api/oauth.v2.access",
    scopes: ["channels:read", "chat:write"],
    mcpEndpoint: "https://slack.com/api/mcp",
  },
  notion: {
    id: "notion",
    name: "Notion",
    authUrl: "https://api.notion.com/v1/oauth/authorize",
    tokenUrl: "https://api.notion.com/v1/oauth/token",
    scopes: [],
    mcpEndpoint: "https://mcp.notion.com/mcp",
  },
  linear: {
    id: "linear",
    name: "Linear",
    authUrl: "https://linear.app/oauth/authorize",
    tokenUrl: "https://api.linear.app/oauth/token",
    scopes: ["read", "write"],
    mcpEndpoint: "https://mcp.linear.app/mcp",
  },
};

/** Generates an OAuth 2.1 PKCE verifier + S256 challenge. */
export function buildPkceChallenge(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function buildOAuthAuthorizeUrl(
  tpl: ConnectorTemplate,
  clientId: string,
  redirectUri: string,
  challenge: string,
  state: string,
): string {
  const url = new URL(tpl.authUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  if (tpl.scopes.length) url.searchParams.set("scope", tpl.scopes.join(" "));
  return url.toString();
}

export type ConnectorCredential = {
  clientId?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: string;
  mcpEndpoint?: string;
};

function connectorsFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "connectors.json");
}

export function loadConnectorCredentials(): Record<string, ConnectorCredential> {
  // Rule R-02: the credentials are written back whole, so an unreadable file is kept aside, never read as empty.
  return readStateFile(connectorsFile(), {} as Record<string, ConnectorCredential>, (text) =>
    jsonObject<Record<string, ConnectorCredential>>(text),
  );
}

export function saveConnectorCredential(id: string, patch: ConnectorCredential): void {
  const file = connectorsFile();
  mkdirSync(dirname(file), { recursive: true });
  const cur = loadConnectorCredentials();
  cur[id] = { ...(cur[id] || {}), ...patch };
  writeFileSync(file, JSON.stringify(cur, null, 2), "utf8");
}

/** Exchanges an OAuth 2.1 PKCE authorization code for an access token and persists it to connectors.json. */
export async function exchangeOAuthCode(
  opts: {
    connectorId: ConnectorTemplate["id"];
    code: string;
    codeVerifier: string;
    clientId: string;
    redirectUri: string;
    clientSecret?: string;
  },
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; connectorId: string; expiresAt?: string; error?: string }> {
  const tpl = CONNECTOR_TEMPLATES[opts.connectorId];
  if (!tpl)
    return {
      ok: false,
      connectorId: opts.connectorId,
      error: `Unknown connector: ${opts.connectorId}`,
    };
  const params = new URLSearchParams({
    grant_type: "authorization_code",
    code: opts.code,
    code_verifier: opts.codeVerifier,
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
  });
  if (opts.clientSecret) params.set("client_secret", opts.clientSecret);
  const res = await fetchFn(tpl.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: params.toString(),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    return {
      ok: false,
      connectorId: tpl.id,
      error: json.error_description || json.error || `Token exchange failed (${res.status})`,
    };
  }
  const expiresAt = json.expires_in
    ? new Date(Date.now() + json.expires_in * 1000).toISOString()
    : undefined;
  saveConnectorCredential(tpl.id, {
    clientId: opts.clientId,
    accessToken: json.access_token,
    ...(json.refresh_token ? { refreshToken: json.refresh_token } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    mcpEndpoint: tpl.mcpEndpoint,
  });
  return { ok: true, connectorId: tpl.id, ...(expiresAt ? { expiresAt } : {}) };
}

const httpMcpSessions = new Map<string, string>();

export {
  discoverOAuthMetadata,
  readMcpOAuthTokens,
  registerDynamicClient,
  saveMcpOAuthToken,
} from "./connectors/mcp-http.js";

/** Streamable HTTP + SSE MCP JSON-RPC 2.0 client with Mcp-Session-Id caching (B-021). */
export async function callHttpMcp(
  endpoint: string,
  method: string,
  params: Record<string, unknown>,
  accessToken?: string,
  fetchFn: typeof fetch = fetch,
): Promise<unknown> {
  const sid = httpMcpSessions.get(endpoint);
  const res = await fetchFn(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(sid ? { "Mcp-Session-Id": sid } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const nextSid = res.headers.get("mcp-session-id");
  if (nextSid) httpMcpSessions.set(endpoint, nextSid);
  if (!res.ok)
    throw new Error(`HTTP MCP ${res.status}: ${await res.text().catch(() => res.statusText)}`);
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("text/event-stream")) {
    const text = await res.text();
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const payload = JSON.parse(line.slice(5).trim()) as {
        result?: unknown;
        error?: { message?: string };
      };
      if (payload.error) throw new Error(payload.error.message || "MCP SSE error");
      if (payload.result !== undefined) return payload.result;
    }
    throw new Error("Empty SSE MCP stream");
  }
  const json = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (json.error) throw new Error(json.error.message || "MCP HTTP error");
  return json.result;
}
