import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  pinnedGgufUrl,
  type LlamacppCatalogEntry,
  type PinnedGgufSource,
} from "./llamacpp-catalog.js";

export type LlamacppSelection = {
  modelId: string;
  modelPath: string;
  sha256: string;
  selectedAt: number;
};

export type InstallProgress = {
  downloadedBytes: number;
  totalBytes: number;
  pct: number;
};

export type InstallResult =
  | {
      ok: true;
      modelId: string;
      modelPath: string;
      sha256: string;
      sourceRepo: string;
      usedFallback: boolean;
      fallbackFrom?: string;
    }
  | {
      ok: false;
      reason: string;
      deleted?: boolean;
    };

export function llamacppModelsDir(irisHome?: string): string {
  const base = irisHome ?? process.env.IRIS_HOME ?? join(homedir(), ".iris");
  return join(base, "models", "llamacpp");
}

export function llamacppSelectionFile(irisHome?: string): string {
  const base = irisHome ?? process.env.IRIS_HOME ?? join(homedir(), ".iris");
  return join(base, "llamacpp-selected.json");
}

/** Single-model selection store: selecting a new model replaces and clears any previous selection. */
export function selectLlamacppModel(
  selection: Omit<LlamacppSelection, "selectedAt"> & { selectedAt?: number },
  irisHome?: string,
): LlamacppSelection {
  const file = llamacppSelectionFile(irisHome);
  mkdirSync(join(file, ".."), { recursive: true });
  const record: LlamacppSelection = {
    modelId: selection.modelId,
    modelPath: selection.modelPath,
    sha256: selection.sha256,
    selectedAt: selection.selectedAt ?? Date.now(),
  };
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
  return record;
}

export function readSelectedLlamacppModel(irisHome?: string): LlamacppSelection | null {
  const file = llamacppSelectionFile(irisHome);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<LlamacppSelection>;
    if (
      typeof parsed.modelId === "string" &&
      typeof parsed.modelPath === "string" &&
      typeof parsed.sha256 === "string"
    ) {
      return {
        modelId: parsed.modelId,
        modelPath: parsed.modelPath,
        sha256: parsed.sha256,
        selectedAt: typeof parsed.selectedAt === "number" ? parsed.selectedAt : 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** Deletes the selected GGUF file (if present) and clears `llamacpp-selected.json`. */
export function uninstallSelectedLlamacppModel(
  irisHome?: string,
): { ok: true; message: string } | { ok: false; message: string } {
  const sel = readSelectedLlamacppModel(irisHome);
  if (!sel) {
    return { ok: false, message: "No llama.cpp model is currently installed." };
  }
  try {
    if (existsSync(sel.modelPath)) rmSync(sel.modelPath, { force: true });
    const file = llamacppSelectionFile(irisHome);
    if (existsSync(file)) rmSync(file, { force: true });
    return { ok: true, message: `Uninstalled ${sel.modelId} and removed its GGUF file.` };
  } catch (err) {
    return {
      ok: false,
      message: `Failed to uninstall ${sel.modelId}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function fetchSourceToFile(
  source: PinnedGgufSource,
  partPath: string,
  fetchFn: typeof fetch,
  onProgress?: (p: InstallProgress) => void,
): Promise<{ ok: true } | { ok: false; status: number; reason: string }> {
  const existingBytes = existsSync(partPath) ? statSync(partPath).size : 0;
  const headers: Record<string, string> = {};
  if (existingBytes > 0) headers.Range = `bytes=${existingBytes}-`;
  const res = await fetchFn(pinnedGgufUrl(source), { headers });
  if (!res.ok && res.status !== 206) {
    return { ok: false, status: res.status, reason: `Download failed (HTTP ${res.status})` };
  }
  const resuming = res.status === 206 && existingBytes > 0;
  let downloaded = resuming ? existingBytes : 0;
  const total = source.sizeBytes;
  const ws = createWriteStream(partPath, { flags: resuming ? "a" : "w" });
  try {
    const reader = res.body?.getReader();
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.byteLength) continue;
        ws.write(value);
        downloaded += value.byteLength;
        onProgress?.({
          downloadedBytes: downloaded,
          totalBytes: total,
          pct: Math.min(100, Math.round((downloaded / total) * 100)),
        });
      }
    } else {
      const buf = new Uint8Array(await res.arrayBuffer());
      ws.write(buf);
      downloaded += buf.byteLength;
      onProgress?.({
        downloadedBytes: downloaded,
        totalBytes: total,
        pct: Math.min(100, Math.round((downloaded / total) * 100)),
      });
    }
    await new Promise<void>((resolve, reject) => {
      ws.on("finish", resolve);
      ws.on("error", reject);
      ws.end();
    });
    return { ok: true };
  } catch (err) {
    ws.destroy();
    return {
      ok: false,
      status: 0,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Resumable GGUF download with sha256 verification, delete-on-mismatch, move into modelsDir, and
 * single-model selection (S92-06 / brief S91-06).
 */
export async function downloadAndInstallLlamacppModel(
  entry: LlamacppCatalogEntry,
  opts: {
    fetchFn?: typeof fetch;
    irisHome?: string;
    modelsDir?: string;
    onProgress?: (p: InstallProgress) => void;
  } = {},
): Promise<InstallResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const modelsDir = opts.modelsDir ?? llamacppModelsDir(opts.irisHome);
  mkdirSync(modelsDir, { recursive: true });

  let activeSource = entry.source;
  let usedFallback = false;
  let fallbackFrom: string | undefined;
  let partPath = join(modelsDir, `${activeSource.file}.part`);
  let dl = await fetchSourceToFile(activeSource, partPath, fetchFn, opts.onProgress);
  if (!dl.ok && dl.status === 404 && entry.fallback) {
    rmSync(partPath, { force: true });
    fallbackFrom = activeSource.repo;
    activeSource = entry.fallback;
    usedFallback = true;
    partPath = join(modelsDir, `${activeSource.file}.part`);
    dl = await fetchSourceToFile(activeSource, partPath, fetchFn, opts.onProgress);
  }
  if (!dl.ok) return { ok: false, reason: dl.reason };

  const actualHash = await sha256File(partPath);
  if (actualHash !== activeSource.sha256) {
    rmSync(partPath, { force: true });
    return {
      ok: false,
      reason: `Checksum mismatch for ${activeSource.file}: expected ${activeSource.sha256}, got ${actualHash}. File deleted.`,
      deleted: true,
    };
  }

  const finalPath = join(modelsDir, activeSource.file);
  renameSync(partPath, finalPath);
  selectLlamacppModel(
    { modelId: entry.id, modelPath: finalPath, sha256: actualHash },
    opts.irisHome,
  );
  return {
    ok: true,
    modelId: entry.id,
    modelPath: finalPath,
    sha256: actualHash,
    sourceRepo: activeSource.repo,
    usedFallback,
    ...(fallbackFrom ? { fallbackFrom } : {}),
  };
}
