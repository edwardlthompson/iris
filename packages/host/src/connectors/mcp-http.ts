import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { decryptAtRest, encryptAtRest } from "../at-rest-crypto.js";
import { jsonObject, readStateFile } from "../state-file.js";
import { irisHomeDir } from "./config.js";
import type { FetchFn } from "./google.js";

export interface OAuthMetadata {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
}

export interface StoredMcpToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  clientId?: string;
  tokenEndpoint?: string;
}

export function mcpOAuthStoreFile(home: string = irisHomeDir()): string {
  return join(home, "mcp-oauth.json");
}

export function readMcpOAuthTokens(
  file: string = mcpOAuthStoreFile(),
): Record<string, StoredMcpToken> {
  // Rule R-02: saveMcpOAuthToken writes this map back, so an unreadable map is kept aside, never read as empty.
  return readStateFile(file, {} as Record<string, StoredMcpToken>, (text) =>
    jsonObject<Record<string, StoredMcpToken>>(decryptAtRest(text.trim())),
  );
}

export function saveMcpOAuthToken(
  serverName: string,
  token: StoredMcpToken,
  file: string = mcpOAuthStoreFile(),
): void {
  const all = readMcpOAuthTokens(file);
  all[serverName] = token;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, encryptAtRest(JSON.stringify(all, null, 2)) + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });
}

function base64Url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export async function discoverOAuthMetadata(
  serverUrl: string,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<OAuthMetadata> {
  const origin = new URL(serverUrl).origin;
  let authServerOrigin = origin;
  try {
    const pr = await fetchFn(`${origin}/.well-known/oauth-protected-resource`);
    if (pr.ok) {
      const prJson = (await pr.json()) as { authorization_servers?: string[] };
      if (prJson.authorization_servers?.[0]) {
        authServerOrigin = new URL(prJson.authorization_servers[0]).origin;
      }
    }
  } catch {
    // fallback to server origin
  }
  const metaRes = await fetchFn(`${authServerOrigin}/.well-known/oauth-authorization-server`);
  if (!metaRes.ok) {
    throw new Error(`OAuth metadata discovery failed (HTTP ${metaRes.status})`);
  }
  const meta = (await metaRes.json()) as {
    authorization_endpoint?: string;
    token_endpoint?: string;
    registration_endpoint?: string;
  };
  if (!meta.authorization_endpoint || !meta.token_endpoint) {
    throw new Error("OAuth metadata missing authorization_endpoint or token_endpoint");
  }
  return {
    authorizationEndpoint: meta.authorization_endpoint,
    tokenEndpoint: meta.token_endpoint,
    ...(meta.registration_endpoint ? { registrationEndpoint: meta.registration_endpoint } : {}),
  };
}

export async function registerDynamicClient(
  registrationEndpoint: string,
  redirectUri: string,
  clientName = "Iris",
  fetchFn: FetchFn = globalThis.fetch,
): Promise<{ clientId: string }> {
  const res = await fetchFn(registrationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: clientName,
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  if (!res.ok) throw new Error(`Dynamic client registration failed (HTTP ${res.status})`);
  const data = (await res.json()) as { client_id?: string };
  if (!data.client_id) throw new Error("Registration response missing client_id");
  return { clientId: data.client_id };
}

export function buildPkceAuthUrl(opts: {
  authorizationEndpoint: string;
  clientId: string;
  redirectUri: string;
  challenge: string;
  scope?: string;
  state: string;
}): string {
  const u = new URL(opts.authorizationEndpoint);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", opts.clientId);
  u.searchParams.set("redirect_uri", opts.redirectUri);
  u.searchParams.set("code_challenge", opts.challenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("state", opts.state);
  if (opts.scope?.trim()) u.searchParams.set("scope", opts.scope.trim());
  return u.toString();
}

export async function exchangeCodeForToken(opts: {
  tokenEndpoint: string;
  clientId: string;
  redirectUri: string;
  code: string;
  verifier: string;
  fetch?: FetchFn | undefined;
}): Promise<StoredMcpToken> {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    code: opts.code,
    code_verifier: opts.verifier,
  });
  const res = await doFetch(opts.tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) throw new Error(`OAuth token exchange failed (HTTP ${res.status})`);
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) throw new Error("OAuth token response missing access_token");
  return {
    accessToken: data.access_token,
    ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
    ...(typeof data.expires_in === "number"
      ? { expiresAt: Date.now() + data.expires_in * 1000 }
      : {}),
    clientId: opts.clientId,
    tokenEndpoint: opts.tokenEndpoint,
  };
}

export async function refreshMcpToken(
  stored: StoredMcpToken,
  fetchFn: FetchFn = globalThis.fetch,
): Promise<StoredMcpToken | null> {
  if (!stored.refreshToken || !stored.tokenEndpoint || !stored.clientId) return null;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: stored.refreshToken,
    client_id: stored.clientId,
  });
  const res = await fetchFn(stored.tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) return null;
  return {
    ...stored,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || stored.refreshToken,
    ...(typeof data.expires_in === "number"
      ? { expiresAt: Date.now() + data.expires_in * 1000 }
      : {}),
  };
}

export async function callMcpStreamableHttp<T = unknown>(opts: {
  url: string;
  method: string;
  params?: Record<string, unknown> | undefined;
  token?: string | undefined;
  fetch?: FetchFn | undefined;
}): Promise<T> {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const res = await doFetch(opts.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(opts.token?.trim() ? { Authorization: `Bearer ${opts.token.trim()}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: opts.method,
      params: opts.params ?? {},
    }),
  });
  if (!res.ok) {
    throw new Error(`MCP HTTP ${res.status}`);
  }
  const ct = res.headers.get("content-type") || "";
  let rpc: { result?: T; error?: { message?: string } } | undefined;
  if (ct.includes("text/event-stream")) {
    const raw = await res.text();
    for (const line of raw.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const chunk = line.slice(5).trim();
      if (!chunk || chunk === "[DONE]") continue;
      const parsed = JSON.parse(chunk) as { result?: T; error?: { message?: string } };
      if (parsed.result !== undefined || parsed.error) rpc = parsed;
    }
  } else {
    rpc = (await res.json()) as { result?: T; error?: { message?: string } };
  }
  if (rpc?.error) throw new Error(rpc.error.message || "MCP RPC error");
  if (!rpc || rpc.result === undefined) throw new Error("MCP response missing result");
  return rpc.result;
}
