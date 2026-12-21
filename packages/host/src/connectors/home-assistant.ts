export interface HaEntityState {
  entity_id: string;
  state: string;
  attributes?: Record<string, unknown>;
  last_changed?: string;
}

export interface HaConfig {
  url: string;
  token: string;
}

/** Resolve Home Assistant REST credentials from explicit config or environment (`HA_URL`, `HA_TOKEN`). */
export function resolveHaConfig(cfg?: Partial<HaConfig>): HaConfig | null {
  const url = String(cfg?.url ?? process.env.HA_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
  const token = String(cfg?.token ?? process.env.HA_TOKEN ?? "").trim();
  if (!url || !token || !/^https?:\/\//i.test(url)) return null;
  return { url, token };
}

/** Fetch entity states from Home Assistant REST API (B-013). */
export async function listHaEntities(
  cfg: HaConfig,
  domain?: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; entities?: HaEntityState[]; error?: string }> {
  try {
    const res = await fetchFn(`${cfg.url}/api/states`, {
      headers: { authorization: `Bearer ${cfg.token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return { ok: false, error: `Home Assistant HTTP ${res.status}` };
    const rows = (await res.json()) as HaEntityState[];
    const filtered = domain
      ? rows.filter((r) => r.entity_id.startsWith(`${domain.toLowerCase()}.`))
      : rows;
    return { ok: true, entities: filtered.slice(0, 120) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Call a Home Assistant service; mutations require explicit approval (`approved: true`) (B-013). */
export async function callHaService(
  cfg: HaConfig,
  input: {
    domain: string;
    service: string;
    entityId?: string;
    data?: Record<string, unknown>;
    approved?: boolean;
  },
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (!input.approved) {
    return { ok: false, error: "Home Assistant service call requires owner approval." };
  }
  const domain = input.domain.replace(/[^a-z0-9_]/gi, "");
  const service = input.service.replace(/[^a-z0-9_]/gi, "");
  if (!domain || !service) return { ok: false, error: "Valid domain and service required." };
  const body: Record<string, unknown> = { ...(input.data || {}) };
  if (input.entityId) body.entity_id = input.entityId;
  try {
    const res = await fetchFn(`${cfg.url}/api/services/${domain}/${service}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${cfg.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `HA service HTTP ${res.status}` };
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Forward natural-language commands to Home Assistant Assist (`/api/conversation/process`) (B-013). */
export async function callHaAssist(
  cfg: HaConfig,
  text: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; reply?: string; error?: string }> {
  try {
    const res = await fetchFn(`${cfg.url}/api/conversation/process`, {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
      body: JSON.stringify({ text: String(text || "").trim() }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return { ok: false, error: `HA Assist HTTP ${res.status}` };
    const data = (await res.json()) as { response?: { speech?: { plain?: { speech?: string } } } };
    return { ok: true, reply: data.response?.speech?.plain?.speech || "Done." };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
