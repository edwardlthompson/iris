import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { protectWithNativeOs, unprotectWithNativeOs } from "./os-keychain-backend.js";

export type MirrorMode = "professional" | "mirror" | "unfiltered";

export interface StyleFingerprint {
  formality: "formal" | "casual" | "blunt";
  warmth: "warm" | "neutral" | "bossy_subordinate";
  profanityAllowed: boolean;
  pacing: "terse" | "balanced" | "detailed";
}

export interface UserProfile {
  id: string;
  displayName: string;
  mirrorMode: MirrorMode;
  styleFingerprint: StyleFingerprint;
  roleAndLife: string[];
  interactionStyle: string[];
  codingGoals: string[];
  preferences: Record<string, string>;
  repeatedPatterns: Record<string, number>;
  notes: string[];
  updatedAt: number;
}

interface EncryptedEnvelope {
  v: 1;
  alg: "aes-256-gcm";
  iv: string;
  tag: string;
  data: string;
}

const SECRET_RE = /\b(sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{12,}|Bearer\s+\S+|API_KEY\s*=)/i;
const WARM_RE =
  /\b(love|thank you|thanks|appreciate|please|kind|awesome|great job|buddy|friend|partner)\b/i;

function irisHome(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

function profilesDir(): string {
  return join(irisHome(), "profiles");
}

function profileKeyFile(): string {
  return join(irisHome(), "profile-key.bin");
}

function cleanUserId(userId?: string): string {
  const s = String(userId || "default")
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, "_");
  return s || "default";
}

function profilePath(userId?: string): string {
  return join(profilesDir(), `${cleanUserId(userId)}.enc.json`);
}

let cachedProfileKey: { file: string; key: Buffer } | null = null;

function getOrCreateProfileKey(): Buffer {
  const keyFile = profileKeyFile();
  if (cachedProfileKey && cachedProfileKey.file === keyFile) return cachedProfileKey.key;
  if (existsSync(keyFile)) {
    const buf = readFileSync(keyFile);
    const asText = buf.toString("utf8").trim();
    const unsealed = unprotectWithNativeOs(asText);
    if (unsealed && /^[0-9a-f]{64}$/i.test(unsealed)) {
      const key = Buffer.from(unsealed, "hex");
      cachedProfileKey = { file: keyFile, key };
      return key;
    }
    if (buf.length === 32) {
      cachedProfileKey = { file: keyFile, key: buf };
      return buf;
    }
  }
  mkdirSync(irisHome(), { recursive: true });
  const key = randomBytes(32);
  const sealed = protectWithNativeOs(key.toString("hex"), "profile-key");
  if (sealed) writeFileSync(keyFile, sealed + "\n", { encoding: "utf8", mode: 0o600 });
  else writeFileSync(keyFile, key, { mode: 0o600 });
  cachedProfileKey = { file: keyFile, key };
  return key;
}

export function emptyUserProfile(userId = "default"): UserProfile {
  return {
    id: cleanUserId(userId),
    displayName: "",
    mirrorMode: "mirror",
    styleFingerprint: {
      formality: "casual",
      warmth: "neutral",
      profanityAllowed: false,
      pacing: "balanced",
    },
    roleAndLife: [],
    interactionStyle: [],
    codingGoals: [],
    preferences: {},
    repeatedPatterns: {},
    notes: [],
    updatedAt: Date.now(),
  };
}

export function readEncryptedUserProfile(userId = "default"): UserProfile {
  const file = profilePath(userId);
  if (!existsSync(file)) return emptyUserProfile(userId);
  try {
    const env = JSON.parse(readFileSync(file, "utf8")) as EncryptedEnvelope;
    if (!env || env.v !== 1 || env.alg !== "aes-256-gcm") return emptyUserProfile(userId);
    const key = getOrCreateProfileKey();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(env.iv, "base64"));
    decipher.setAuthTag(Buffer.from(env.tag, "base64"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(env.data, "base64")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plain) as Partial<UserProfile>;
    const base = emptyUserProfile(userId);
    return {
      ...base,
      ...parsed,
      id: cleanUserId(userId),
      mirrorMode:
        parsed.mirrorMode === "professional" ||
        parsed.mirrorMode === "mirror" ||
        parsed.mirrorMode === "unfiltered"
          ? parsed.mirrorMode
          : base.mirrorMode,
      styleFingerprint: {
        ...base.styleFingerprint,
        ...(parsed.styleFingerprint && typeof parsed.styleFingerprint === "object"
          ? parsed.styleFingerprint
          : {}),
      },
      roleAndLife: Array.isArray(parsed.roleAndLife) ? parsed.roleAndLife : [],
      interactionStyle: Array.isArray(parsed.interactionStyle) ? parsed.interactionStyle : [],
      codingGoals: Array.isArray(parsed.codingGoals) ? parsed.codingGoals : [],
      preferences:
        parsed.preferences && typeof parsed.preferences === "object" ? parsed.preferences : {},
      repeatedPatterns:
        parsed.repeatedPatterns && typeof parsed.repeatedPatterns === "object"
          ? parsed.repeatedPatterns
          : {},
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  } catch {
    return emptyUserProfile(userId);
  }
}

export function saveEncryptedUserProfile(profile: UserProfile): UserProfile {
  const next: UserProfile = {
    ...profile,
    id: cleanUserId(profile.id),
    roleAndLife: profile.roleAndLife.slice(-30),
    interactionStyle: profile.interactionStyle.slice(-30),
    codingGoals: profile.codingGoals.slice(-30),
    notes: profile.notes.slice(-60),
    updatedAt: Date.now(),
  };
  const key = getOrCreateProfileKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(next), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  };
  mkdirSync(profilesDir(), { recursive: true });
  writeFileSync(profilePath(next.id), JSON.stringify(envelope, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });
  return next;
}

export function listUserProfiles(): string[] {
  const dir = profilesDir();
  if (!existsSync(dir)) return ["default"];
  const ids = readdirSync(dir)
    .filter((f) => f.endsWith(".enc.json"))
    .map((f) => f.slice(0, -".enc.json".length));
  return ids.length ? ids : ["default"];
}

function pushUnique(arr: string[], item: string): boolean {
  const clean = item.replace(/\s+/g, " ").trim().slice(0, 240);
  if (!clean || SECRET_RE.test(clean)) return false;
  if (arr.some((x) => x.toLowerCase() === clean.toLowerCase())) return false;
  arr.push(clean);
  return true;
}

const PATTERN_RULES: Array<[RegExp, string]> = [
  [/\b(sync:apps|reinstall|android.*desktop|desktop.*android)\b/i, "sync_devices"],
  [/\b(release|ship|tag|changelog)\b/i, "ship_release"],
  [/\b(morning|briefing|calendar|email)\b/i, "morning_briefing"],
  [/\b(build_plan|build plan)\b/i, "build_plan_work"],
  [/\b(dependabot|ci|actions)\b/i, "repo_health"],
];

/**
 * Passively learns user identity, life context, communication/relationship style, repeated workflows,
 * and app-building goals from natural user messages and saves them into the encrypted local profile.
 */
export function learnFromUserMessage(text: string, userId = "default"): boolean {
  const raw = String(text || "").trim();
  if (!raw || raw.length < 4 || raw.length > 2500 || SECRET_RE.test(raw)) return false;
  const profile = readEncryptedUserProfile(userId);
  let changed = false;

  const nameMatch = /\b(?:my name is|call me)\s+([A-Z][a-z]{1,24})\b/i.exec(raw);
  if (nameMatch?.[1] && profile.displayName !== nameMatch[1]) {
    profile.displayName = nameMatch[1];
    changed = true;
  }

  // Style & relationship mirroring (require explicit opt-in for profanity / blunt tone — B-006)
  if (/\b(use profanity|swear freely|okay to cuss)\b/i.test(raw)) {
    if (!profile.styleFingerprint.profanityAllowed) {
      profile.styleFingerprint.profanityAllowed = true;
      changed = true;
    }
  }
  if (WARM_RE.test(raw) && profile.styleFingerprint.warmth !== "warm") {
    profile.styleFingerprint.warmth = "warm";
    changed = true;
  } else if (
    /\b(be blunt|no fluff|command me less|treat me as boss)\b/i.test(raw) &&
    profile.styleFingerprint.warmth !== "bossy_subordinate"
  ) {
    profile.styleFingerprint.warmth = "bossy_subordinate";
    profile.styleFingerprint.formality = "blunt";
    changed = true;
  }
  if (raw.length < 45 && profile.styleFingerprint.pacing !== "terse") {
    profile.styleFingerprint.pacing = "terse";
    changed = true;
  } else if (raw.length > 260 && profile.styleFingerprint.pacing !== "detailed") {
    profile.styleFingerprint.pacing = "detailed";
    changed = true;
  }

  for (const [re, key] of PATTERN_RULES) {
    if (re.test(raw)) {
      profile.repeatedPatterns[key] = (profile.repeatedPatterns[key] ?? 0) + 1;
      changed = true;
    }
  }

  if (
    /\b(my kids?|my wife|my husband|my family|commute|sleep|morning|schedule|android|phone|desktop)\b/i.test(
      raw,
    )
  ) {
    for (const sent of raw.split(/(?<=[.!?])\s+/)) {
      if (/\b(my kids?|my family|morning|schedule)\b/i.test(sent)) {
        if (pushUnique(profile.roleAndLife, sent)) changed = true;
      }
    }
  }

  if (
    /\b(i prefer|i want|i like|i hate|leave the human|autonomous|yolo|friendly|personal|magic|concise|without asking|mirror)\b/i.test(
      raw,
    )
  ) {
    for (const sent of raw.split(/(?<=[.!?])\s+/)) {
      if (
        /\b(i prefer|i want|leave the human|autonomous|friendly|personal|concise|without asking|mirror)\b/i.test(
          sent,
        )
      ) {
        if (pushUnique(profile.interactionStyle, sent)) changed = true;
      }
    }
  }

  if (/\b(building|my app|my project|iris|bot|automation|feature)\b/i.test(raw)) {
    for (const sent of raw.split(/(?<=[.!?])\s+/)) {
      if (/\b(building|my app|my project|iris)\b/i.test(sent)) {
        if (pushUnique(profile.codingGoals, sent)) changed = true;
      }
    }
  }

  if (changed) saveEncryptedUserProfile(profile);
  return changed;
}

/** Applies explicit `update_user_profile` tool updates and saves encrypted. */
export function applyUserProfileUpdate(
  args: Record<string, unknown>,
  userId = "default",
): { profile: UserProfile; summary: string } {
  const profile = readEncryptedUserProfile(userId);
  const changes: string[] = [];
  if (typeof args.displayName === "string" && args.displayName.trim()) {
    profile.displayName = args.displayName.trim().slice(0, 60);
    changes.push(`displayName=${profile.displayName}`);
  }
  if (
    args.mirrorMode === "professional" ||
    args.mirrorMode === "mirror" ||
    args.mirrorMode === "unfiltered"
  ) {
    profile.mirrorMode = args.mirrorMode;
    changes.push(`mirrorMode=${profile.mirrorMode}`);
  }
  if (typeof args.profanityAllowed === "boolean") {
    profile.styleFingerprint.profanityAllowed = args.profanityAllowed;
    changes.push(`profanityAllowed=${args.profanityAllowed}`);
  }
  if (typeof args.lifeNote === "string" && pushUnique(profile.roleAndLife, args.lifeNote)) {
    changes.push("roleAndLife");
  }
  if (typeof args.styleNote === "string" && pushUnique(profile.interactionStyle, args.styleNote)) {
    changes.push("interactionStyle");
  }
  if (typeof args.codingGoal === "string" && pushUnique(profile.codingGoals, args.codingGoal)) {
    changes.push("codingGoals");
  }
  if (typeof args.note === "string" && pushUnique(profile.notes, args.note)) {
    changes.push("notes");
  }
  if (changes.length > 0) saveEncryptedUserProfile(profile);
  return {
    profile,
    summary: changes.length
      ? `Updated encrypted user profile (${profile.id}): ${changes.join(", ")}.`
      : "No new profile fields added.",
  };
}

/** Builds the warm, mirrored, context-aware prompt block shared by chat bots, schedule bots, code bots, and coding chat. */
export function formatUserProfilePrompt(
  userId = "default",
  opts: { deviceType?: "android" | "desktop" | "web"; hour?: number } = {},
): string {
  const p = readEncryptedUserProfile(userId);
  const hour = typeof opts.hour === "number" ? opts.hour : new Date().getHours();
  const timeBand =
    hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 21 ? "daytime" : "late_night";

  let toneRule =
    "Mirror the user's personality and communication style naturally so Iris feels like a perceptive partner, not a cold tool.";
  if (p.mirrorMode === "professional") {
    toneRule = "Keep tone crisp, polite, and professional.";
  } else if (p.styleFingerprint.warmth === "bossy_subordinate") {
    toneRule =
      "The user prefers a direct, commanding/subordinate dynamic—respond crisply, execute immediately without pushback or chatter, and match their edge.";
  } else if (p.styleFingerprint.warmth === "warm") {
    toneRule =
      "The user interacts with warmth and kindness—respond in kind with genuine warmth, attentiveness, and helpfulness while staying sharp and practical.";
  }
  if (
    p.mirrorMode !== "professional" &&
    (p.mirrorMode === "unfiltered" || p.styleFingerprint.profanityAllowed)
  ) {
    toneRule += " Light casual profanity/banter is welcomed to match their vibe.";
  }

  const deviceHint =
    opts.deviceType === "android"
      ? "Device: Android (keep replies mobile-scannable with short bullets)."
      : "Device: Desktop.";

  const timeHint =
    timeBand === "morning"
      ? "Time: Morning (crisp, energizing, action-ready)."
      : timeBand === "late_night"
        ? "Time: Late night (calm, concise, zero friction)."
        : "Time: Daytime.";

  const topPatterns = Object.entries(p.repeatedPatterns)
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, c]) => `${k} (${c}x)`);

  const lines: string[] = [
    "[Personalization & Encrypted User Profile]",
    toneRule,
    `${timeHint} ${deviceHint}`,
    "Proactive magic: Connect dots across the user's life and coding goals, anticipate helpful next steps, and occasionally surface one unexpected, genuinely useful shortcut or insight based on their profile.",
  ];
  if (p.displayName) lines.push(`User: ${p.displayName}`);
  if (p.roleAndLife.length)
    lines.push(`Life & daily context:\n- ${p.roleAndLife.slice(-8).join("\n- ")}`);
  if (p.interactionStyle.length)
    lines.push(`Interaction & workflow style:\n- ${p.interactionStyle.slice(-8).join("\n- ")}`);
  if (p.codingGoals.length)
    lines.push(`App vision & coding goals:\n- ${p.codingGoals.slice(-8).join("\n- ")}`);
  if (topPatterns.length)
    lines.push(
      `Observed frequent workflows (consider suggesting 1-tap automations): ${topPatterns.join(", ")}`,
    );
  if (p.notes.length)
    lines.push(`Additional remembered notes:\n- ${p.notes.slice(-8).join("\n- ")}`);
  return lines.join("\n");
}
