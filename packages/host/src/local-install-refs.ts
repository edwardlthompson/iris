/**
 * The Ollama reference behind each Artificial Analysis row the host last listed, keyed by the row's id, with the file an
 * install imports when Ollama cannot pull the row by its tag. The Legs sheet names a row by its id; an install, uninstall
 * or cancel resolves that id here, so only a row the host itself listed can start an install. Catalog ids are not listed
 * here: they already are Ollama tags, so they pass through unchanged as a pull.
 */
import type { ImportSpec } from "./local-llm-import.js";

export interface InstallSource {
  /** The Ollama reference the install creates or pulls. */
  ref: string;
  /** The GGUF file to import under that reference, or null when Ollama pulls the build by its tag. */
  importFrom: ImportSpec | null;
}

const sources = new Map<string, InstallSource>();

/** Replaces the remembered rows with the ones just listed. */
export function rememberInstallRefs(
  models: ReadonlyArray<{ id: string; installRef: string | null; importFrom?: ImportSpec | null }>,
): void {
  sources.clear();
  for (const m of models) {
    if (m.installRef) sources.set(m.id, { ref: m.installRef, importFrom: m.importFrom ?? null });
  }
}

/**
 * The install source for a model id. An Artificial Analysis id (aa:...) resolves only to a row listed last, and an
 * unknown one resolves to null. Any other id is a catalog id: an Ollama tag, pulled as it is.
 */
export function resolveInstallSource(modelId: string): InstallSource | null {
  if (!modelId.startsWith("aa:")) return { ref: modelId, importFrom: null };
  return sources.get(modelId) ?? null;
}

/** The Ollama reference for a model id, for an uninstall or a cancel. Same resolution as {@link resolveInstallSource}. */
export function resolveInstallRef(modelId: string): string | null {
  return resolveInstallSource(modelId)?.ref ?? null;
}
