import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { jsonArray, readStateFile } from "./state-file.js";

const execFileAsync = promisify(execFile);

export interface RagChunk {
  id: string;
  source: string;
  text: string;
  tf: Record<string, number>;
}

function ragPath(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "rag-index.json");
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function tfVector(text: string): Record<string, number> {
  const words = tokenize(text);
  const counts: Record<string, number> = {};
  for (const w of words) counts[w] = (counts[w] || 0) + 1;
  const norm = Math.sqrt(Object.values(counts).reduce((s, n) => s + n * n, 0)) || 1;
  for (const k of Object.keys(counts)) counts[k] = (counts[k] ?? 0) / norm;
  return counts;
}

function cosine(a: Record<string, number>, b: Record<string, number>): number {
  let sum = 0;
  for (const [k, v] of Object.entries(a)) {
    if (b[k]) sum += v * b[k];
  }
  return sum;
}

export function loadRagIndex(): RagChunk[] {
  // Rule R-02: the index is written back with its new chunks, so an unreadable index is kept aside, never read as empty.
  return readStateFile(ragPath(), [] as RagChunk[], (text) => jsonArray<RagChunk>(text));
}

function saveRagIndex(chunks: RagChunk[]): void {
  writeFileSync(ragPath(), JSON.stringify(chunks.slice(-4000)), "utf8");
}

/** Chunk and index text under `source` into the persistent local vector store. */
export function indexRagText(source: string, content: string): number {
  const clean = String(content || "").trim();
  if (!clean) return 0;
  const existing = loadRagIndex().filter((c) => c.source !== source);
  let i = 0;
  let added = 0;
  while (i < clean.length) {
    const slice = clean.slice(i, i + 800);
    existing.push({ id: `${source}#${added}`, source, text: slice, tf: tfVector(slice) });
    added += 1;
    if (i + 800 >= clean.length) break;
    i += 680;
  }
  saveRagIndex(existing);
  return added;
}

/** Recursively index markdown/text/code files from a local folder. */
export function indexRagFolder(dirPath: string): { files: number; chunks: number } {
  const EXTS = new Set([".md", ".txt", ".ts", ".js", ".py", ".json"]);
  let files = 0;
  let chunks = 0;
  const walk = (dir: string) => {
    for (const ent of readdirSync(dir)) {
      if (ent === "node_modules" || ent === ".git" || ent === "dist") continue;
      const full = join(dir, ent);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (EXTS.has(extname(ent).toLowerCase()) && st.size < 250_000) {
        files += 1;
        chunks += indexRagText(full, readFileSync(full, "utf8"));
      }
    }
  };
  walk(resolve(dirPath));
  return { files, chunks };
}

/** Query the local vector store by cosine similarity and return top-k chunks. */
export function queryRag(
  query: string,
  topK = 5,
): Array<{ source: string; score: number; text: string }> {
  const qv = tfVector(query);
  return loadRagIndex()
    .map((c) => ({ source: c.source, score: cosine(qv, c.tf), text: c.text }))
    .filter((r) => r.score > 0.03)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/** Build a NotebookLM-style 2-host audio briefing script and optionally render WAV via Windows SAPI. */
export async function synthesizeAudioBriefing(opts: {
  title: string;
  summary: string;
  renderAudio?: boolean;
}): Promise<{ script: string; audioPath?: string }> {
  const lines = opts.summary
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*#>\s]+/, "").trim())
    .filter(Boolean)
    .slice(0, 12);
  const script = [
    `Alex: Welcome to your ${opts.title} briefing.`,
    ...lines.map((l, idx) => `${idx % 2 === 0 ? "Sam" : "Alex"}: ${l}`),
    "Alex: That wraps up today's briefing. Tap any item in Iris to dig deeper.",
  ].join("\n");
  if (!opts.renderAudio || process.platform !== "win32") return { script };
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "exports");
  mkdirSync(dir, { recursive: true });
  const wav = join(dir, `briefing-${Date.now()}.wav`);
  const ps = `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav.replace(/'/g, "''")}'); $s.Speak('${script.replace(/'/g, "''").slice(0, 3000)}'); $s.Dispose()`;
  const ok = await execFileAsync("powershell", ["-NoProfile", "-Command", ps], {
    windowsHide: true,
    timeout: 15_000,
  })
    .then(() => existsSync(wav))
    .catch(() => false);
  return ok ? { script, audioPath: wav } : { script };
}
