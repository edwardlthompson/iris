/**
 * Clean-room OpenSandbox lifecycle client & egress policy evaluator with local OS-sandbox fallback.
 * Adapted from opensandbox-group/OpenSandbox (Apache-2.0, 614dca01e248af8c9ada1aabb581a07b024c54ca).
 */
import { runOsSandboxedCommand, validateSandboxPathAcls } from "./os-sandbox.js";

export type SandboxState =
  "Pending" | "Running" | "Pausing" | "Paused" | "Resuming" | "Stopping" | "Terminated" | "Failed";

export type EgressRule = { action: "allow" | "deny"; target: string };
export type EgressPolicy = { defaultAction: "allow" | "deny"; rules: EgressRule[] };

export type SandboxRecord = {
  id: string;
  image: string;
  state: SandboxState;
  createdAt: number;
  endpoint?: string | undefined;
  egress?: EgressPolicy | undefined;
  reason?: string | undefined;
};

const VALID_TRANSITIONS: Record<SandboxState, readonly SandboxState[]> = {
  Pending: ["Running", "Failed", "Stopping", "Terminated"],
  Running: ["Pausing", "Stopping", "Terminated", "Failed"],
  Pausing: ["Paused", "Failed", "Stopping", "Terminated"],
  Paused: ["Resuming", "Stopping", "Terminated", "Failed"],
  Resuming: ["Running", "Failed", "Stopping", "Terminated"],
  Stopping: ["Terminated", "Failed"],
  Terminated: [],
  Failed: ["Terminated"],
};

export function transitionSandboxState(
  record: SandboxRecord,
  next: SandboxState,
  reason?: string,
): SandboxRecord {
  if (record.state !== next && !VALID_TRANSITIONS[record.state].includes(next)) {
    throw new Error(`Invalid sandbox transition: ${record.state} -> ${next}`);
  }
  return { ...record, state: next, ...(reason !== undefined ? { reason } : {}) };
}

const METADATA_HOSTS = new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "metadata",
  "fd00:ec2::254",
  "::ffff:169.254.169.254",
  "::ffff:a9fe:a9fe",
]);

function isMetadataHost(host: string): boolean {
  const bare = host
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "")
    .toLowerCase();
  if (METADATA_HOSTS.has(bare)) return true;
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(bare)) return true;
  if (/^::ffff:(?:169\.254\.\d{1,3}\.\d{1,3}|a9fe:[0-9a-f]{1,4})$/.test(bare)) return true;
  return false;
}

function hostMatches(host: string, target: string): boolean {
  const h = host
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "")
    .toLowerCase();
  const t = target
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "")
    .toLowerCase()
    .trim();
  if (!t) return false;
  if (t.startsWith("*.")) return h === t.slice(2) || h.endsWith(`.${t.slice(2)}`);
  return h === t;
}

/** Evaluate whether outbound access to `hostOrUrl` is allowed under an OpenSandbox egress policy. */
export function isEgressAllowed(policy: EgressPolicy, hostOrUrl: string): boolean {
  let host = hostOrUrl.trim();
  if (/^[a-z]+:\/\//i.test(host)) {
    try {
      host = new URL(host).hostname;
    } catch {
      return false;
    }
  }
  const isBracketed = /^\[.*\]$/.test(host);
  host = host.replace(/^\[|\]$/g, "");
  if (!isBracketed && (host.match(/:/g)?.length ?? 0) === 1) {
    host = host.replace(/:\d+$/, "");
  }
  host = host.replace(/\.+$/, "").toLowerCase();
  if (!host) return false;
  // Block cloud metadata endpoints (incl. IPv6-mapped & AWS IMDSv2) unless explicitly allowed.
  const matched = policy.rules.find((r) => hostMatches(host, r.target));
  if (matched) return matched.action === "allow";
  if (isMetadataHost(host)) return false;
  return policy.defaultAction === "allow";
}

export type OpenSandboxClientOpts = {
  baseUrl?: string | undefined;
  apiKey?: string | undefined;
  egressAuth?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
  localCwd?: string | undefined;
};

/** Unified client talking to an OpenSandbox server, falling back to Iris `os-sandbox.ts` locally. */
export class OpenSandboxClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly egressAuth: string;
  private readonly fetchImpl: typeof fetch;
  private readonly localCwd: string;

  constructor(opts: OpenSandboxClientOpts = {}) {
    this.baseUrl = (opts.baseUrl ?? process.env.OPENSANDBOX_URL ?? "").replace(/\/+$/, "");
    this.apiKey = opts.apiKey ?? process.env.OPEN_SANDBOX_API_KEY ?? "";
    this.egressAuth = opts.egressAuth ?? process.env.OPENSANDBOX_EGRESS_AUTH ?? "";
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.localCwd = opts.localCwd ?? process.cwd();
  }

  get mode(): "remote" | "local" {
    return this.baseUrl ? "remote" : "local";
  }

  private headers(egress = false): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.apiKey) h["OPEN-SANDBOX-API-KEY"] = this.apiKey;
    if (egress && this.egressAuth) h["OPENSANDBOX-EGRESS-AUTH"] = this.egressAuth;
    return h;
  }

  async create(image: string, egress?: EgressPolicy): Promise<SandboxRecord> {
    if (this.mode === "local") {
      return { id: `local-${Date.now()}`, image, state: "Running", createdAt: Date.now(), egress };
    }
    const res = await this.fetchImpl(`${this.baseUrl}/sandboxes`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ image, ...(egress ? { egress } : {}) }),
    });
    if (!res.ok) throw new Error(`OpenSandbox create failed (${res.status})`);
    return (await res.json()) as SandboxRecord;
  }

  async lifecycle(id: string, action: "pause" | "resume" | "delete"): Promise<{ ok: boolean }> {
    if (this.mode === "local") return { ok: true };
    const method = action === "delete" ? "DELETE" : "POST";
    const path =
      action === "delete"
        ? `/sandboxes/${encodeURIComponent(id)}`
        : `/sandboxes/${encodeURIComponent(id)}/${action}`;
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, { method, headers: this.headers() });
    if (!res.ok) throw new Error(`OpenSandbox ${action} failed (${res.status})`);
    return { ok: true };
  }

  async exec(sandbox: SandboxRecord, command: string, timeoutMs = 60_000): Promise<string> {
    if (this.mode === "local") {
      const acl = validateSandboxPathAcls(command, this.localCwd);
      if (acl) throw new Error(acl);
      return runOsSandboxedCommand(command, this.localCwd, { timeoutMs });
    }
    const url = `${(sandbox.endpoint || this.baseUrl).replace(/\/+$/, "")}/command`;
    const res = await this.fetchImpl(url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ command, timeoutMs }),
    });
    if (!res.ok) throw new Error(`OpenSandbox exec failed (${res.status})`);
    const body = (await res.json()) as { output?: string };
    return body.output ?? "";
  }

  async setEgressPolicy(endpoint: string, policy: EgressPolicy): Promise<EgressPolicy> {
    const res = await this.fetchImpl(`${endpoint.replace(/\/+$/, "")}/policy`, {
      method: "PUT",
      headers: this.headers(true),
      body: JSON.stringify(policy),
    });
    if (!res.ok) throw new Error(`OpenSandbox egress policy failed (${res.status})`);
    return (await res.json()) as EgressPolicy;
  }
}
