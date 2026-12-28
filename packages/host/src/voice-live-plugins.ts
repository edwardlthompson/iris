/**
 * Clean-room live voice chat model plugin registry (speech-to-speech engines).
 * Adapted from NousResearch/hermes-agent (MIT, 985c9fe317d169a1d5d23bc432d8a70b8a7d87c7):
 * speech/voice/live_engines.py, grok_live.py, live_policy.py.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { irisHome } from "./iris-home.js";

export type VoiceLiveEngineId =
  "auto" | "chained" | "gpt-live" | "grok-live" | "gemini-live" | "elevenlabs-live";

export type VoiceLivePluginMeta = {
  id: Exclude<VoiceLiveEngineId, "auto" | "chained">;
  label: string;
  vendor: string;
  aliases: readonly string[];
  envKeys: readonly string[];
  realtimeUrl: string;
  defaultModel: string;
  defaultVoice: string;
  /** True when the plugin must be selected explicitly so TTS keys never auto-bill voice minutes. */
  optInOnly?: boolean;
};

export const AUTO_ORDER: readonly VoiceLivePluginMeta["id"][] = [
  "gpt-live",
  "grok-live",
  "gemini-live",
];

export const VOICE_LIVE_PLUGINS: readonly VoiceLivePluginMeta[] = [
  {
    id: "grok-live",
    label: "Grok Voice (xAI Realtime)",
    vendor: "xAI",
    aliases: ["grok", "groklive", "grok-voice", "xai"],
    envKeys: ["XAI_API_KEY"],
    realtimeUrl: "wss://api.x.ai/v1/realtime",
    defaultModel: "grok-4.7-voice",
    defaultVoice: "ara",
  },
  {
    id: "gpt-live",
    label: "GPT-Live (OpenAI Realtime)",
    vendor: "OpenAI",
    aliases: ["gptlive", "live", "openai"],
    envKeys: ["OPENAI_API_KEY"],
    realtimeUrl: "wss://api.openai.com/v1/realtime",
    defaultModel: "gpt-4o-realtime-preview",
    defaultVoice: "alloy",
  },
  {
    id: "gemini-live",
    label: "Gemini Live",
    vendor: "Google",
    aliases: ["geminilive", "gemini"],
    envKeys: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
    realtimeUrl: "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage",
    defaultModel: "gemini-2.5-flash-native-audio-latest",
    defaultVoice: "Aoede",
  },
  {
    id: "elevenlabs-live",
    label: "ElevenLabs Live",
    vendor: "ElevenLabs",
    aliases: ["elevenlabs", "elevenlabslive", "eleven-live", "11labs"],
    envKeys: ["ELEVENLABS_API_KEY"],
    realtimeUrl: "wss://api.elevenlabs.io/v1/convai/conversation",
    defaultModel: "eleven_flash_v2_5",
    defaultVoice: "Rachel",
    optInOnly: true,
  },
];

/** Shared one-voice delegation policy (clean-room adaptation of hermes-agent `live_policy.py`). */
export const VOICE_LIVE_DELEGATION_POLICY =
  "You are the voice of Iris. Speak naturally in first person and never mention delegation mechanics. " +
  "Do not emit backchannel interjections while the user speaks. Stop immediately when interrupted. " +
  "Keep greetings/thanks brief yourself; hand all factual lookups, repo tasks, memory queries, and actions " +
  "to Iris via ask_iris / steer_iris / cancel_iris, then read the returned answer accurately once.";

export type VoiceLivePref = {
  mode: VoiceLiveEngineId;
  voice?: string | undefined;
  model?: string | undefined;
  updatedAt: number;
};

export function normalizeVoiceLiveMode(raw: unknown): VoiceLiveEngineId {
  const s = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!s || s === "auto") return "auto";
  if (s === "chained" || s === "default" || s === "iris") return "chained";
  for (const p of VOICE_LIVE_PLUGINS) {
    if (p.id === s || p.aliases.includes(s)) return p.id;
  }
  return "auto";
}

function readEnvFileKeys(home: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of ["litellm.env", ".env"]) {
    const p = join(home, name);
    if (!existsSync(p)) continue;
    try {
      for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
        const m = /^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/.exec(line);
        if (m?.[1] && m[2]) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    } catch {
      /* ignore unreadable env file */
    }
  }
  return out;
}

function resolveKey(keys: readonly string[], env: NodeJS.ProcessEnv, home: string): string {
  const fileEnv = readEnvFileKeys(home);
  for (const k of keys) {
    const v = (env[k] || fileEnv[k] || "").trim();
    if (v) return v;
  }
  return "";
}

export type VoiceLiveEngineStatus = {
  id: VoiceLivePluginMeta["id"];
  label: string;
  vendor: string;
  ready: boolean;
  optInOnly: boolean;
  defaultModel: string;
  defaultVoice: string;
  realtimeUrl: string;
  missingEnv: string[];
};

export function listVoiceLiveStatuses(
  env: NodeJS.ProcessEnv = process.env,
  home = irisHome(),
): VoiceLiveEngineStatus[] {
  return VOICE_LIVE_PLUGINS.map((p) => {
    const hasKey = Boolean(resolveKey(p.envKeys, env, home));
    return {
      id: p.id,
      label: p.label,
      vendor: p.vendor,
      ready: hasKey,
      optInOnly: Boolean(p.optInOnly),
      defaultModel: p.defaultModel,
      defaultVoice: p.defaultVoice,
      realtimeUrl: p.realtimeUrl,
      missingEnv: hasKey ? [] : [...p.envKeys],
    };
  });
}

/** Resolve requested mode against ready engines (auto never selects opt-in ElevenLabs). */
export function resolveVoiceLiveMode(
  requested: VoiceLiveEngineId,
  statuses: readonly VoiceLiveEngineStatus[],
): Exclude<VoiceLiveEngineId, "auto"> {
  if (requested === "chained") return "chained";
  if (requested === "auto") {
    for (const id of AUTO_ORDER) {
      if (statuses.find((s) => s.id === id && s.ready && !s.optInOnly)) return id;
    }
    return "chained";
  }
  return statuses.find((s) => s.id === requested && s.ready) ? requested : "chained";
}

function prefPath(home = irisHome()): string {
  return join(home, "voice-live.json");
}

export function readVoiceLivePref(home = irisHome()): VoiceLivePref {
  const p = prefPath(home);
  if (!existsSync(p)) return { mode: "auto", updatedAt: 0 };
  try {
    const raw = JSON.parse(readFileSync(p, "utf8")) as Partial<VoiceLivePref>;
    return {
      mode: normalizeVoiceLiveMode(raw.mode),
      ...(typeof raw.voice === "string" && raw.voice.trim()
        ? { voice: raw.voice.trim().slice(0, 64) }
        : {}),
      ...(typeof raw.model === "string" && raw.model.trim()
        ? { model: raw.model.trim().slice(0, 80) }
        : {}),
      updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : 0,
    };
  } catch {
    return { mode: "auto", updatedAt: 0 };
  }
}

export function saveVoiceLivePref(
  patch: { mode?: unknown; voice?: string | undefined; model?: string | undefined },
  home = irisHome(),
  now = Date.now(),
): VoiceLivePref {
  const prev = readVoiceLivePref(home);
  const next: VoiceLivePref = {
    mode: patch.mode !== undefined ? normalizeVoiceLiveMode(patch.mode) : prev.mode,
    ...(patch.voice !== undefined
      ? patch.voice.trim()
        ? { voice: patch.voice.trim().slice(0, 64) }
        : {}
      : prev.voice
        ? { voice: prev.voice }
        : {}),
    ...(patch.model !== undefined
      ? patch.model.trim()
        ? { model: patch.model.trim().slice(0, 80) }
        : {}
      : prev.model
        ? { model: prev.model }
        : {}),
    updatedAt: now,
  };
  const p = prefPath(home);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(next, null, 2), "utf8");
  return next;
}

export function getVoiceLiveStatusSnapshot(
  env: NodeJS.ProcessEnv = process.env,
  home = irisHome(),
) {
  const pref = readVoiceLivePref(home);
  const engines = listVoiceLiveStatuses(env, home);
  const resolved = resolveVoiceLiveMode(pref.mode, engines);
  return {
    mode: pref.mode,
    voice: pref.voice,
    model: pref.model,
    resolved,
    engines,
    autoOrder: AUTO_ORDER,
    policy: VOICE_LIVE_DELEGATION_POLICY,
  };
}

/**
 * Create a live voice session descriptor (never returns raw provider API keys).
 * For `grok-live`, exchanges XAI_API_KEY for a short-lived ephemeral client secret via xAI's endpoint.
 */
export async function createVoiceLiveSession(opts: {
  engine?: unknown;
  voice?: string | undefined;
  model?: string | undefined;
  env?: NodeJS.ProcessEnv | undefined;
  home?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
}) {
  const env = opts.env ?? process.env;
  const home = opts.home ?? irisHome();
  const fetchImpl = opts.fetchImpl ?? fetch;
  const engines = listVoiceLiveStatuses(env, home);
  const requested = normalizeVoiceLiveMode(opts.engine ?? readVoiceLivePref(home).mode);
  const resolved = resolveVoiceLiveMode(requested, engines);
  if (resolved === "chained") {
    return {
      ok: true as const,
      engine: "chained" as const,
      reason:
        requested === "auto" || requested === "chained"
          ? "Using Iris chained voice (STT -> Iris bot -> TTS)."
          : `${requested} credential missing; fell back to Iris chained voice.`,
    };
  }
  const meta = VOICE_LIVE_PLUGINS.find((p) => p.id === resolved)!;
  const voice = opts.voice?.trim() || meta.defaultVoice;
  const model = opts.model?.trim() || meta.defaultModel;
  if (resolved === "grok-live") {
    const key = resolveKey(meta.envKeys, env, home);
    const res = await fetchImpl("https://api.x.ai/v1/realtime/client_secrets", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ expires_after: { seconds: 300 } }),
    });
    if (!res.ok) {
      return {
        ok: false as const,
        engine: resolved,
        error: `xAI Grok Voice token mint failed (${res.status}).`,
      };
    }
    const body = (await res.json()) as { value?: string; client_secret?: { value?: string } };
    const token = body.value || body.client_secret?.value || "";
    if (!token) {
      return {
        ok: false as const,
        engine: resolved,
        error: "xAI Grok Voice returned no ephemeral token.",
      };
    }
    return {
      ok: true as const,
      engine: resolved,
      realtimeUrl: meta.realtimeUrl,
      model,
      voice,
      clientSecret: token,
      instructions: VOICE_LIVE_DELEGATION_POLICY,
    };
  }
  return {
    ok: true as const,
    engine: resolved,
    realtimeUrl: meta.realtimeUrl,
    model,
    voice,
    instructions: VOICE_LIVE_DELEGATION_POLICY,
  };
}
