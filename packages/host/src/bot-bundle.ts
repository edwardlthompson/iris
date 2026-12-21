import type { IrisBot, IrisSchedule } from "./bots-schedules.js";

export interface IrisBotBundle {
  format: "irisbot.v1";
  exportedAt: string;
  bot: Omit<IrisBot, "id" | "createdAt">;
  schedules: Array<Omit<IrisSchedule, "id" | "botId" | "lastRunAt">>;
  skills: Array<{ slug: string; content: string }>;
  kb?: Array<{ title: string; source: string; text: string }>;
}

const SECRET_PATTERNS = [
  /\b(sk-[A-Za-z0-9_-]{12,})\b/g,
  /\b(ghp_[A-Za-z0-9]{12,})\b/g,
  /\b(Bearer\s+)[A-Za-z0-9._-]{12,}/gi,
  /\b(xox[baprs]-[A-Za-z0-9-]{12,})\b/g,
];

function redactSecrets(text: string): string {
  let out = String(text || "");
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (_m, p1) =>
      String(p1).toLowerCase().startsWith("bearer ") ? `${p1}***` : "***",
    );
  }
  return out;
}

/** Build a portable, secret-redacted `.irisbot.json` export bundle with schedules, skills, and optional KB (B-044). */
export function buildIrisBotBundle(input: {
  bot: IrisBot;
  schedules?: IrisSchedule[];
  skills?: Array<{ slug: string; content: string }>;
  kb?: Array<{ title: string; source: string; text: string }>;
}): IrisBotBundle {
  const { id: _id, createdAt: _createdAt, ...botRest } = input.bot;
  void _id;
  void _createdAt;
  return {
    format: "irisbot.v1",
    exportedAt: new Date().toISOString(),
    bot: {
      ...botRest,
      systemPrompt: redactSecrets(botRest.systemPrompt || ""),
    },
    schedules: (input.schedules || []).map((s) => {
      const { id: _sid, botId: _bid, lastRunAt: _lr, ...rest } = s;
      void _sid;
      void _bid;
      void _lr;
      return { ...rest, prompt: redactSecrets(rest.prompt || "") };
    }),
    skills: (input.skills || []).map((sk) => ({
      slug: sk.slug,
      content: redactSecrets(sk.content),
    })),
    ...(input.kb
      ? {
          kb: input.kb.map((k) => ({
            title: redactSecrets(k.title),
            source: k.source,
            text: redactSecrets(k.text),
          })),
        }
      : {}),
  };
}

/** Validate and parse an imported `.irisbot.json` bundle (B-044). */
export function parseIrisBotBundle(raw: string): IrisBotBundle | null {
  try {
    const obj = JSON.parse(raw) as Partial<IrisBotBundle>;
    if (!obj || obj.format !== "irisbot.v1" || !obj.bot || typeof obj.bot.name !== "string") {
      return null;
    }
    return {
      format: "irisbot.v1",
      exportedAt: String(obj.exportedAt || new Date().toISOString()),
      bot: obj.bot,
      schedules: Array.isArray(obj.schedules) ? obj.schedules : [],
      skills: Array.isArray(obj.skills) ? obj.skills : [],
      ...(Array.isArray(obj.kb) ? { kb: obj.kb } : {}),
    };
  } catch {
    return null;
  }
}
