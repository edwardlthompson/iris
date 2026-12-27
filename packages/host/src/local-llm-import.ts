/**
 * Getting a local build that Ollama cannot pull by its tag: one GGUF file Hugging Face hosts for the build's quant.
 * Ollama imports that file by its path (`ollama create <name> -f Modelfile`), so the install needs only the file and
 * the name it is saved under. A build split over several files is not imported (it is never picked here). A vision
 * projector (mmproj) and a speculative draft model (dflash, mtp) are helpers for the model, never the model itself.
 */
import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export interface RepoFile {
  path: string;
  size: number;
}

/** The build an install imports: its Hugging Face repository, its quant, and the size the listing gave for its file. */
export interface ImportSpec {
  repo: string;
  quant: string;
  bytes: number;
}

/**
 * The chat format of Muse Glimmer 1.5. Its GGUF carries a Jinja template that Ollama 0.40 does not apply, so the Modelfile
 * says the format itself. Checked on this PC: with this template the model's reply is "The capital of France is Paris.".
 */
const MUSE_TEMPLATE =
  "{{- if .System }}<|start|>system<|message|>{{ .System }}<|eot|>{{ end }}" +
  '{{ range .Messages }}{{ if eq .Role "user" }}<|start|>user<|message|>{{ .Content }}<|eot|>' +
  '{{ else if eq .Role "assistant" }}<|start|>assistant<|message|>{{ .Content }}<|eot|>{{ end }}{{ end }}' +
  "<|start|>assistant";

const CHAT_FORMATS: ReadonlyArray<{ match: RegExp; template: string; stops: readonly string[] }> = [
  { match: /Muse-Glimmer-1\.5/i, template: MUSE_TEMPLATE, stops: ["<|eot|>"] },
];

/**
 * The Modelfile that imports a GGUF file: its FROM line, plus the chat format for a model that needs one. A model with no
 * known format gets only the FROM line, which is what Ollama uses for any GGUF it can read.
 */
export function modelfileFor(repo: string, ggufPath: string): string {
  const from = importModelfile(ggufPath);
  const format = CHAT_FORMATS.find((f) => f.match.test(repo));
  if (!format) return from;
  const stops = format.stops.map((s) => `PARAMETER stop "${s}"\n`).join("");
  return `${from}TEMPLATE """${format.template}"""\n${stops}`;
}

/**
 * The name a downloaded GGUF is saved under: the repository and the quant joined, with only letters, digits, dots, dashes
 * and underscores, so it can never leave the imports folder.
 */
export function importFileName(repo: string, quant: string): string {
  const base = `${repo}--${quant}`
    .replace(/[\\/]+/g, "--")
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .replace(/\.{2,}/g, "_");
  return `${base}.gguf`;
}

/** A file of several parts: "-00001-of-00002.gguf". Ollama does not import these. */
const MULTIPART = /-\d{5}-of-\d{5}\.gguf$/i;
/** A projector or a draft model that sits beside the model. */
const SIDE_FILE = /(mmproj|dflash|(^|[\\/])(mtp|draft)[-_])/i;
const REPO = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The one GGUF file of this quant, or null. Null when no file matches, when more than one does (an ambiguous build is
 * never guessed), when the match is split over parts, or when its size is unknown.
 */
export function pickSingleGguf(files: readonly RepoFile[], quant: string): RepoFile | null {
  const q = String(quant || "").trim();
  if (!q) return null;
  // The quant must be the whole tail of the name, so Q4_K never matches a Q4_K_M file.
  const tail = new RegExp(`(^|[-_.])${escapeRegExp(q)}\\.gguf$`, "i");
  const hits = (files || []).filter((f) => {
    if (!f || typeof f.path !== "string" || !(f.size > 0)) return false;
    if (!/\.gguf$/i.test(f.path) || MULTIPART.test(f.path) || SIDE_FILE.test(f.path)) return false;
    return tail.test(f.path.split("/").pop() ?? "");
  });
  return hits.length === 1 ? hits[0]! : null;
}

/** The Modelfile that imports one GGUF file: a single FROM line. Refuses a path that could add other Modelfile lines. */
export function importModelfile(ggufPath: string): string {
  const path = String(ggufPath || "").replace(/\\/g, "/");
  if (!path || /[\r\n"]/.test(path)) throw new Error("Unsafe model file path.");
  return `FROM ${path}\n`;
}

/** The Hugging Face URL that serves one file of a repository's main branch, with each path segment encoded. */
export function resolveUrl(repo: string, path: string): string {
  return `https://huggingface.co/${repo}/resolve/main/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The files in a repository, from its public tree listing. Directories are left out; nothing is downloaded. */
export async function listRepoFiles(
  repo: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RepoFile[]> {
  if (!REPO.test(repo)) throw new Error("Invalid Hugging Face repository.");
  const res = await fetchImpl(
    `https://huggingface.co/api/models/${repo}/tree/main?recursive=true`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!res.ok) throw new Error(`Hugging Face listing failed (HTTP ${res.status}).`);
  const body = (await res.json()) as unknown;
  if (!Array.isArray(body)) return [];
  const out: RepoFile[] = [];
  for (const f of body as Array<{ type?: unknown; path?: unknown; size?: unknown }>) {
    if (f?.type !== "file" || typeof f.path !== "string") continue;
    out.push({ path: f.path, size: Number(f.size) || 0 });
  }
  return out;
}

/**
 * Downloads one URL to a file, counting the bytes as they arrive. An aborted signal stops the transfer and the error
 * is thrown; the caller removes the partial file.
 */
export async function downloadFile(
  url: string,
  dest: string,
  opts: {
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
    onBytes?: (received: number, total: number) => void;
  } = {},
): Promise<void> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const init: RequestInit = opts.signal
    ? { redirect: "follow", signal: opts.signal }
    : { redirect: "follow" };
  const res = await fetchImpl(url, init);
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`);
  const total = Number(res.headers.get("content-length")) || 0;
  let received = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      received += chunk.length;
      opts.onBytes?.(received, total);
      done(null, chunk);
    },
  });
  if (!res.body) {
    await pipeline(Readable.from([]), createWriteStream(dest));
    return;
  }
  await pipeline(Readable.fromWeb(res.body as never), counter, createWriteStream(dest));
}
