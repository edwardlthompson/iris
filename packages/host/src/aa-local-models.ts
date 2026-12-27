/**
 * Every local model Artificial Analysis has scored, for the Legs sheet's local list. A model counts as local when its
 * weights are published on Hugging Face (the snapshot's `huggingFaceId`). Its size comes from the published parameter
 * count. These sizes are estimates: a Q4 GGUF takes about 0.61 bytes per parameter (Q4_K_M averages 4.85 bits a weight),
 * plus a little for the context cache. The Iris catalog keeps its own measured sizes, so a model the catalog lists is
 * not repeated here. A model outside the catalog installs from its Ollama tag when it has one (`pull` "ollama"). A
 * single-file GGUF with no Ollama tag is imported from its Hugging Face repository (`pull` "no-tag"). A sharded GGUF
 * has no install path, so it stays listed without an Install control.
 */
import { canonicalModelKey } from "./benchmark-ladder.js";
import type { HardwareReport } from "./image-hardware.js";
import { modelFits } from "./local-llm-catalog.js";
import type { ImportSpec } from "./local-llm-import.js";

/** Q4_K_M averages about 4.85 bits per weight, which is about 0.61 bytes per parameter. */
export const Q4_BYTES_PER_PARAM = 0.61;
/** Room for the context cache on top of the weights, in GB. */
export const CONTEXT_GB = 2;

/** Whether Ollama pulls a build by its tag: "ollama" does; "sharded" and "no-tag" do not; "unknown" is never pullable. */
export type PullStatus = "ollama" | "sharded" | "no-tag" | "unknown";

export interface AaCodingSnapshotRow {
  name: string;
  /** AA's Intelligence Index, or null when AA publishes none for the model. */
  score: number | null;
  cost?: number | null;
  huggingFaceId?: string;
  paramsB?: number | null;
  retired?: boolean;
  /** The smallest 4-bit GGUF build on Hugging Face, when the phone's build check found one. */
  build?: { repo: string; quant: string; bytes: number; source?: string; pull?: PullStatus } | null;
  /** AA's coding-agent score for the same model, when AA publishes one (a local row only). */
  codingScore?: number | null;
}

export interface AaLocalModel {
  id: string;
  label: string;
  /** AA's Intelligence Index, or null when AA publishes none (the model is listed, unscored). */
  aaScore: number | null;
  /** AA's coding-agent score, when AA publishes one for the model; shown beside the Intelligence Index. */
  codingScore: number | null;
  paramsB: number | null;
  diskGb: number | null;
  vramGb: number | null;
  /** The published parameter count is known, so the size and the fit can be judged. */
  sizeKnown: boolean;
  /** The sizes above are estimates from the parameter count, not measured downloads. */
  sizeEstimated: boolean;
  feasible: boolean;
  /** Its size is known and it does not fit this device. A model with an unknown size is never "too big". */
  tooBig: boolean;
  retired: boolean;
  /** The 4-bit build the size is measured from, or null when the size is estimated from the parameter count. */
  build: { repo: string; quant: string; bytes: number } | null;
  /** The Ollama reference the install gives the build (hf.co/<repo>:<quant>), or null when Iris cannot install it. */
  installRef: string | null;
  /** Ollama already lists the reference. */
  installed: boolean;
  /** Iris can install the build: Ollama pulls it by its tag, or Iris imports its single GGUF file. */
  installable: boolean;
  /** Whether Ollama pulls the build by its tag, from the phone's check. Null for a model with no build, or an older snapshot. */
  pull: PullStatus | null;
  /** For a build Ollama cannot pull by its tag, the file an install imports. Null when Ollama pulls the build. */
  importFrom: ImportSpec | null;
  source: "huggingface";
}

/** Lowercase letters and digits only, so "Qwen 3.5 27B" and "qwen3.5-27b" match. */
const keyOf = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Disk and VRAM for a build of this many bytes: its measured size, with the context cache added to VRAM. */
export function sizeFromBytes(bytes: number): { diskGb: number; vramGb: number } {
  const diskGb = Math.round((bytes / 1e9) * 10) / 10;
  return { diskGb, vramGb: Math.round((diskGb + CONTEXT_GB) * 10) / 10 };
}

/** The Ollama reference that pulls a build from Hugging Face, such as hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS. */
export function installRefOf(build: { repo: string; quant: string }): string {
  return `hf.co/${build.repo}:${build.quant}`;
}

/** Disk and VRAM need for a model of this many billion parameters, or null when the count is not known. */
export function aaLocalSize(
  paramsB: number | null | undefined,
): { diskGb: number; vramGb: number } | null {
  if (typeof paramsB !== "number" || !Number.isFinite(paramsB) || paramsB <= 0) return null;
  const diskGb = Math.round(paramsB * Q4_BYTES_PER_PARAM * 10) / 10;
  const vramGb = Math.round((diskGb + CONTEXT_GB) * 10) / 10;
  return { diskGb, vramGb };
}

/**
 * The open-weight models among the AA coding rows, highest AA score first. `skipKeys` are the catalog's AA keys, so a
 * model the catalog already lists is left out here. A model appears once even if AA lists it twice.
 */
export function aaLocalModels(
  rows: AaCodingSnapshotRow[],
  hw: HardwareReport,
  skipKeys: ReadonlySet<string> = new Set(),
  installedRefs: ReadonlySet<string> = new Set(),
): AaLocalModel[] {
  const skip = new Set([...skipKeys].map(keyOf));
  const seen = new Set<string>();
  const out: AaLocalModel[] = [];
  for (const row of rows) {
    if (!row.huggingFaceId) continue;
    const key = keyOf(canonicalModelKey(row.name));
    if (!key || skip.has(key) || seen.has(key)) continue;
    seen.add(key);
    const built = row.build && row.build.bytes > 0 ? row.build : null;
    // A build Ollama pulls by its tag installs by that tag. A build with no tag installs by importing its single GGUF file,
    // under the same hf.co name. A split build, or one whose status is unknown, has no install. A build with no pull status is from an older snapshot.
    const pullable = built !== null && (built.pull === undefined || built.pull === "ollama");
    const importable = built !== null && built.pull === "no-tag";
    const installRef = built && (pullable || importable) ? installRefOf(built) : null;
    const importFrom: ImportSpec | null =
      built && importable ? { repo: built.repo, quant: built.quant, bytes: built.bytes } : null;
    const size = built ? sizeFromBytes(built.bytes) : aaLocalSize(row.paramsB);
    const feasible = size ? modelFits(size.vramGb, hw) : false;
    out.push({
      id: `aa:${key}`,
      label: row.name,
      aaScore: Number.isFinite(row.score) ? (row.score as number) : null,
      codingScore: row.codingScore ?? null,
      paramsB: size && typeof row.paramsB === "number" ? row.paramsB : null,
      diskGb: size?.diskGb ?? null,
      vramGb: size?.vramGb ?? null,
      sizeKnown: size !== null,
      sizeEstimated: size !== null && !built,
      feasible,
      tooBig: size !== null && !feasible,
      retired: row.retired === true,
      build: built ? { repo: built.repo, quant: built.quant, bytes: built.bytes } : null,
      installRef,
      installed: installRef !== null && installedRefs.has(installRef.toLowerCase()),
      installable: installRef !== null,
      pull: built?.pull ?? null,
      importFrom,
      source: "huggingface",
    });
  }
  return out.sort(
    (a, b) => (b.aaScore ?? -1) - (a.aaScore ?? -1) || a.label.localeCompare(b.label),
  );
}

/** The coding rows of the benchmark snapshot, with anything malformed dropped. */
export function aaCodingRowsFromSnapshot(snapshot: unknown): AaCodingSnapshotRow[] {
  return snapshotRows(snapshot, "aaCoding");
}

/**
 * Every open-weight model AA has scored, best first, from the snapshot. The Legs sheet and the ladder share this list.
 * A row AA publishes no Intelligence Index for keeps a null score and stays listed. Its AA coding-agent score, when AA
 * publishes one for the same Hugging Face model, rides along as `codingScore`.
 */
export function aaLocalRowsFromSnapshot(snapshot: unknown): AaCodingSnapshotRow[] {
  const coding = new Map<string, number>();
  for (const row of snapshotRows(snapshot, "aaCoding")) {
    if (row.huggingFaceId && row.score !== null)
      coding.set(row.huggingFaceId.toLowerCase(), row.score);
  }
  return snapshotRows(snapshot, "aaLocal").map((row) => {
    const codingScore = row.huggingFaceId ? coding.get(row.huggingFaceId.toLowerCase()) : undefined;
    return codingScore === undefined ? row : { ...row, codingScore };
  });
}

/** The rows under one field of the benchmark snapshot, with anything malformed dropped. */
function snapshotRows(snapshot: unknown, field: "aaCoding" | "aaLocal"): AaCodingSnapshotRow[] {
  const rows = (snapshot as Record<string, unknown> | null)?.[field];
  if (!Array.isArray(rows)) return [];
  const out: AaCodingSnapshotRow[] = [];
  for (const raw of rows) {
    const r = raw as Partial<AaCodingSnapshotRow> | null;
    if (!r || typeof r.name !== "string" || !r.name.trim()) continue;
    const scored = typeof r.score === "number" && Number.isFinite(r.score);
    // A local row with no Intelligence Index carries an explicit null score and stays listed. A coding row needs a score.
    if (!scored && !(field === "aaLocal" && r.score === null)) continue;
    const build = snapshotBuild(r.build);
    out.push({
      name: r.name,
      score: scored ? (r.score as number) : null,
      cost: typeof r.cost === "number" ? r.cost : null,
      ...(typeof r.huggingFaceId === "string" && r.huggingFaceId
        ? { huggingFaceId: r.huggingFaceId }
        : {}),
      paramsB: typeof r.paramsB === "number" ? r.paramsB : null,
      ...(r.retired === true ? { retired: true } : {}),
      ...(build ? { build } : {}),
    });
  }
  return out;
}

/** The measured 4-bit build a snapshot row carries, or null when it is missing or malformed. */
function snapshotBuild(raw: unknown): AaCodingSnapshotRow["build"] {
  const b = raw as
    | { repo?: unknown; quant?: unknown; bytes?: unknown; source?: unknown; pull?: unknown }
    | null
    | undefined;
  if (!b || typeof b.repo !== "string" || !b.repo.trim()) return null;
  if (typeof b.quant !== "string" || !b.quant.trim()) return null;
  if (typeof b.bytes !== "number" || !Number.isFinite(b.bytes) || b.bytes <= 0) return null;
  const pull = PULL_STATUSES.has(b.pull as PullStatus) ? (b.pull as PullStatus) : undefined;
  return {
    repo: b.repo,
    quant: b.quant,
    bytes: b.bytes,
    ...(typeof b.source === "string" ? { source: b.source } : {}),
    ...(pull ? { pull } : {}),
  };
}

const PULL_STATUSES: ReadonlySet<PullStatus> = new Set<PullStatus>([
  "ollama",
  "sharded",
  "no-tag",
  "unknown",
]);
