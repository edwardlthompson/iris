// Client-side synced cloud keys and direct offline Cloud-mode chat (BUILD_PLAN #26).

export const CLOUD_KEY_SYNC_STORAGE_KEY = "iris.cloudKeySync";
export const CLOUD_KEYS_STORAGE_KEY = "iris.cloudSyncedKeys";
export const CLOUD_OFFLINE_QUEUE_KEY = "iris.cloudOfflineQueue";

const PROVIDER_ORDER = ["venice", "openai", "deepseek", "anthropic", "gemini"];

const DEFAULT_MODELS = {
  venice: "llama-3.3-70b",
  openai: "gpt-4o-mini",
  deepseek: "deepseek-chat",
  anthropic: "claude-sonnet-4-20250514",
  gemini: "gemini-2.5-flash",
};

const OPENAI_ENDPOINTS = {
  venice: "https://api.venice.ai/api/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  deepseek: "https://api.deepseek.com/chat/completions",
};

export function isCloudKeySyncEnabled(storage) {
  try {
    return storage?.getItem(CLOUD_KEY_SYNC_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setCloudKeySyncEnabled(storage, enabled) {
  try {
    storage?.setItem(CLOUD_KEY_SYNC_STORAGE_KEY, enabled ? "on" : "off");
    if (!enabled) storage?.removeItem(CLOUD_KEYS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  return Boolean(enabled);
}

export function loadSyncedCloudKeys(storage) {
  try {
    const raw = JSON.parse(storage?.getItem(CLOUD_KEYS_STORAGE_KEY) || "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = {};
    for (const p of PROVIDER_ORDER) {
      if (typeof raw[p] === "string" && raw[p].trim()) out[p] = raw[p].trim();
    }
    return out;
  } catch {
    return {};
  }
}

export function saveSyncedCloudKeys(storage, keys) {
  const clean = {};
  if (keys && typeof keys === "object") {
    for (const p of PROVIDER_ORDER) {
      if (typeof keys[p] === "string" && keys[p].trim()) clean[p] = keys[p].trim();
    }
  }
  try {
    storage?.setItem(CLOUD_KEYS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function loadOfflineCloudQueue(storage) {
  try {
    const raw = JSON.parse(storage?.getItem(CLOUD_OFFLINE_QUEUE_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function appendOfflineCloudTurn(storage, turn) {
  const queue = loadOfflineCloudQueue(storage);
  queue.push(turn);
  try {
    storage?.setItem(CLOUD_OFFLINE_QUEUE_KEY, JSON.stringify(queue.slice(-100)));
  } catch {
    // ignore storage errors
  }
  return queue;
}

export function clearSyncedOfflineTurns(storage, ids) {
  const done = new Set(Array.isArray(ids) ? ids : []);
  const next = loadOfflineCloudQueue(storage).filter((t) => !done.has(t.id));
  try {
    storage?.setItem(CLOUD_OFFLINE_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function pickDirectProvider(keys, preferredModel = "") {
  const lower = String(preferredModel || "").toLowerCase();
  const hints = [
    ["venice", keys.venice],
    ["openai", keys.openai],
    ["gpt-", keys.openai],
    ["deepseek", keys.deepseek],
    ["anthropic", keys.anthropic],
    ["claude", keys.anthropic],
    ["gemini", keys.gemini],
  ];
  for (const [hint, val] of hints) {
    if (lower.includes(hint) && val) {
      const provider = hint === "gpt-" ? "openai" : hint === "claude" ? "anthropic" : hint;
      return { provider, apiKey: val };
    }
  }
  for (const p of PROVIDER_ORDER) {
    if (keys[p]) return { provider: p, apiKey: keys[p] };
  }
  return null;
}

export function buildDirectMessages(items, prompt) {
  const history = Array.isArray(items)
    ? items
        .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m?.text === "string" && m.text.trim())
        .slice(-16)
        .map((m) => ({ role: m.role, content: m.text }))
    : [];
  const last = history[history.length - 1];
  if (!last || last.role !== "user" || last.content !== prompt) {
    history.push({ role: "user", content: prompt });
  }
  return history;
}

export async function sendDirectCloudChatClient({
  keys,
  items = [],
  prompt,
  preferredModel = "",
  fetchFn = globalThis.fetch,
}) {
  const picked = pickDirectProvider(keys || {}, preferredModel);
  if (!picked) {
    throw new Error("No synced cloud API keys on this device. Connect to your PC host once with key sync enabled.");
  }
  const { provider, apiKey } = picked;
  const model = DEFAULT_MODELS[provider];
  const messages = buildDirectMessages(items, prompt);

  if (provider === "anthropic") {
    const res = await fetchFn("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({ model, max_tokens: 2048, messages }),
    });
    if (!res.ok) throw new Error(`Anthropic API returned HTTP ${res.status}`);
    const data = await res.json();
    const text = (data.content || [])
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text)
      .join("");
    const tokens = (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0);
    return { provider, model, text, tokens, costUsd: Math.round(tokens * 0.000003 * 1e6) / 1e6 };
  }

  if (provider === "gemini") {
    const contents = messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents, generationConfig: { maxOutputTokens: 2048 } }),
    });
    if (!res.ok) throw new Error(`Gemini API returned HTTP ${res.status}`);
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
    const tokens =
      (data.usageMetadata?.promptTokenCount || 0) + (data.usageMetadata?.candidatesTokenCount || 0);
    return { provider, model, text, tokens, costUsd: Math.round(tokens * 0.000001 * 1e6) / 1e6 };
  }

  const res = await fetchFn(OPENAI_ENDPOINTS[provider], {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, max_tokens: 2048 }),
  });
  if (!res.ok) throw new Error(`${provider} API returned HTTP ${res.status}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "";
  const tokens = (data.usage?.prompt_tokens || 0) + (data.usage?.completion_tokens || 0);
  return { provider, model: data.model || model, text, tokens, costUsd: Math.round(tokens * 0.000002 * 1e6) / 1e6 };
}

function nativeIrisLink(win = globalThis) {
  const p = win?.Capacitor?.Plugins?.IrisLink;
  return p && typeof p.saveCloudKeys === "function" ? p : null;
}

export function hasNativeCloudVault(win = globalThis) {
  return Boolean(nativeIrisLink(win));
}

/** Save mirrored keys into Android Keystore (never plaintext localStorage on Android, CO-1). */
export async function saveKeysToVault(keys, storage, win = globalThis) {
  const plugin = nativeIrisLink(win);
  if (plugin) {
    try {
      storage?.removeItem?.(CLOUD_KEYS_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    return plugin.saveCloudKeys({ keys: keys || {} });
  }
  const saved = saveSyncedCloudKeys(storage, keys);
  const providers = Object.keys(saved);
  return { ok: true, count: providers.length, providers, backedBy: "browser-storage" };
}

export async function getVaultStatus(storage, win = globalThis) {
  const plugin = nativeIrisLink(win);
  if (plugin && typeof plugin.cloudKeyStatus === "function") {
    return plugin.cloudKeyStatus();
  }
  const providers = Object.keys(loadSyncedCloudKeys(storage));
  return { count: providers.length, providers, backedBy: "browser-storage" };
}

export async function clearVault(storage, win = globalThis) {
  try {
    storage?.removeItem?.(CLOUD_KEYS_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  const plugin = nativeIrisLink(win);
  if (plugin && typeof plugin.clearCloudKeys === "function") {
    await plugin.clearCloudKeys();
  }
  return { ok: true };
}

export async function runOfflineCloudChat({
  storage,
  items = [],
  prompt,
  preferredModel = "",
  fetchFn = globalThis.fetch,
  win = globalThis,
}) {
  const plugin = nativeIrisLink(win);
  if (plugin && typeof plugin.cloudDirectChat === "function") {
    const lower = String(preferredModel || "").toLowerCase();
    const provider = lower.includes("claude") || lower.includes("anthropic")
      ? "anthropic"
      : lower.includes("gemini")
        ? "gemini"
        : lower.includes("deepseek")
          ? "deepseek"
          : lower.includes("gpt-") || lower.includes("openai")
            ? "openai"
            : "";
    return plugin.cloudDirectChat({
      provider,
      model: "",
      messages: buildDirectMessages(items, prompt),
      maxTokens: 2048,
    });
  }
  return sendDirectCloudChatClient({
    keys: loadSyncedCloudKeys(storage),
    items,
    prompt,
    preferredModel,
    fetchFn,
  });
}

export async function runOfflineCloudImage({ provider = "", model = "", prompt, width = 1024, height = 1024, win = globalThis }) {
  const plugin = nativeIrisLink(win);
  if (plugin && typeof plugin.cloudDirectImage === "function") {
    return plugin.cloudDirectImage({ provider, model, prompt, width, height });
  }
  throw new Error("Offline cloud image generation requires Android Keystore vault.");
}

export async function runOfflineCloudCoding({ vendor, action = "launch", repoUrl = "", prompt = "", runId = "", win = globalThis }) {
  const plugin = nativeIrisLink(win);
  if (plugin && typeof plugin.cloudCodingRun === "function") {
    return plugin.cloudCodingRun({ vendor, action, repoUrl, prompt, runId });
  }
  throw new Error("Offline cloud coding runs require Android Keystore vault.");
}
