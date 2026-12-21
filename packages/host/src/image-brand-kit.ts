import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";

export interface BrandKit {
  id: string;
  name: string;
  palette: string[];
  fontStyle?: string;
  negativeConstraints?: string;
  styleTokens?: string;
}

function filePath(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "brand-kits.json");
}

export function listBrandKits(): BrandKit[] {
  return safeReadJson<BrandKit[]>(filePath(), []);
}

/** Save a reusable Brand Kit / Style Element with exact hex swatches & negative constraints (E-026, E-033). */
export function saveBrandKit(kit: Omit<BrandKit, "id"> & { id?: string }): BrandKit[] {
  const palette = (kit.palette ?? [])
    .map((h) => String(h).trim())
    .filter((h) => /^#[0-9a-f]{3,8}$/i.test(h))
    .slice(0, 8);
  const id = kit.id || `bk-${Date.now().toString(36)}`;
  const next: BrandKit = {
    id,
    name: String(kit.name || "Brand Kit").slice(0, 60),
    palette,
    ...(kit.fontStyle ? { fontStyle: kit.fontStyle.slice(0, 80) } : {}),
    ...(kit.negativeConstraints
      ? { negativeConstraints: kit.negativeConstraints.slice(0, 300) }
      : {}),
    ...(kit.styleTokens ? { styleTokens: kit.styleTokens.slice(0, 300) } : {}),
  };
  const all = listBrandKits().filter((k) => k.id !== id);
  all.unshift(next);
  atomicWriteJson(filePath(), all.slice(0, 40));
  return all;
}

/** Apply a saved Brand Kit to a prompt & negative prompt pair (E-033). */
export function applyBrandKitToPrompt(
  prompt: string,
  kit: BrandKit,
): { prompt: string; negativePrompt: string } {
  const parts = [prompt.trim()];
  if (kit.palette.length) parts.push(`strict color palette ${kit.palette.join(", ")}`);
  if (kit.fontStyle) parts.push(`${kit.fontStyle} typography`);
  if (kit.styleTokens) parts.push(kit.styleTokens);
  return {
    prompt: parts.filter(Boolean).join(", "),
    negativePrompt: kit.negativeConstraints || "",
  };
}
