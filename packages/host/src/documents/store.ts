import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DOC_KINDS, type DocKind } from "./spec.js";

export const IMAGE_KINDS = ["png", "jpg", "webp"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];
export type StoredKind = DocKind | ImageKind;
const ALL_STORED_KINDS: readonly StoredKind[] = [...DOC_KINDS, ...IMAGE_KINDS];

export const MAX_DOC_BYTES = 8 * 1024 * 1024;

/** A path segment made only of letters, digits, dashes and underscores. Anything else becomes an underscore. */
export function safeSegment(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
}

function documentsRoot(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "documents");
}

export function documentPath(ownerId: string, id: string, kind: StoredKind): string {
  return join(documentsRoot(), safeSegment(ownerId), `${safeSegment(id)}.${kind}`);
}

export const newDocumentId = (): string => randomBytes(8).toString("hex");

/** Stores a rendered file under the bot that made it. Returns the path it was written to. */
export function saveDocumentFile(
  ownerId: string,
  id: string,
  kind: StoredKind,
  bytes: Buffer,
): string {
  const file = documentPath(ownerId, id, kind);
  mkdirSync(join(documentsRoot(), safeSegment(ownerId)), { recursive: true });
  writeFileSync(file, bytes);
  return file;
}

/** The stored bytes, or null when the file is missing or over the size cap. */
export function readDocumentFile(ownerId: string, id: string, kind: StoredKind): Buffer | null {
  const file = documentPath(ownerId, id, kind);
  if (!existsSync(file) || statSync(file).size > MAX_DOC_BYTES) return null;
  return readFileSync(file);
}

/** The name the user sees: the given name or the title, sanitized, with the kind's extension. */
export function documentFilename(title: string, kind: StoredKind, filename?: string): string {
  const base = (filename || title)
    .replace(new RegExp(`\\.${kind}$`, "i"), "")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 _-]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "document"}.${kind}`;
}

export function kindFromFilename(name: string): StoredKind | null {
  const ext = name.split(".").pop()?.toLowerCase();
  return ALL_STORED_KINDS.find((k) => k === ext) ?? null;
}
