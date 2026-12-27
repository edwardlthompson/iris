import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  createWriteStream,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { irisHome } from "./iris-home.js";
import {
  downloadFile,
  importFileName,
  listRepoFiles,
  modelfileFor,
  pickSingleGguf,
  resolveUrl,
  type ImportSpec,
  type RepoFile,
} from "./local-llm-import.js";

export type LocalInstallProgress = {
  modelId: string;
  stage: "manager" | "model";
  pct: number;
  phase: "downloading" | "installing" | "ready" | "error";
  detail: string;
};

export function findOllamaExe(): string | null {
  const candidates = [
    process.env.LOCALAPPDATA
      ? join(process.env.LOCALAPPDATA, "Programs", "Ollama", "ollama.exe")
      : "",
    "C:\\Program Files\\Ollama\\ollama.exe",
    "/usr/local/bin/ollama",
    "/usr/bin/ollama",
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  try {
    const out = execFileSync(process.platform === "win32" ? "where" : "which", ["ollama"], {
      windowsHide: true,
      encoding: "utf8",
      timeout: 3000,
    });
    const first = out.split(/\r?\n/)[0]?.trim();
    if (first && existsSync(first)) return first;
  } catch {
    /* not on PATH */
  }
  return null;
}

async function downloadAndInstallOllamaWin(
  modelId: string,
  onProgress: (ev: LocalInstallProgress) => void,
): Promise<boolean> {
  const dest = join(tmpdir(), "OllamaSetup.exe");
  onProgress({
    modelId,
    stage: "manager",
    pct: 5,
    phase: "downloading",
    detail: "Downloading OllamaSetup.exe…",
  });
  const res = await fetch("https://ollama.com/download/OllamaSetup.exe").catch(() => null);
  if (!res?.ok || !res.body) return false;
  const total = Number(res.headers.get("content-length") || 0);
  let loaded = 0;
  const out = createWriteStream(dest);
  const reader = Readable.fromWeb(res.body as never);
  await new Promise<void>((resolve, reject) => {
    reader.on("data", (chunk: Buffer) => {
      loaded += chunk.length;
      const pct = total > 0 ? Math.min(75, Math.round((loaded / total) * 75)) : 35;
      onProgress({
        modelId,
        stage: "manager",
        pct,
        phase: "downloading",
        detail: `Downloading Ollama (${Math.round(loaded / 1048576)} MB${total ? ` / ${Math.round(total / 1048576)} MB` : ""})…`,
      });
    });
    reader.on("error", reject);
    out.on("finish", resolve);
    out.on("error", reject);
    reader.pipe(out);
  });
  onProgress({
    modelId,
    stage: "manager",
    pct: 85,
    phase: "installing",
    detail: "Running Ollama silent installer…",
  });
  await new Promise<void>((resolve) => {
    const p = spawn(dest, ["/VERYSILENT", "/NORESTART"], { windowsHide: true, stdio: "ignore" });
    p.on("error", () => resolve());
    p.on("close", () => resolve());
  });
  for (let i = 0; i < 15; i++) {
    if (findOllamaExe()) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return Boolean(findOllamaExe());
}

async function ensureOllamaReady(
  onProgress: (ev: LocalInstallProgress) => void,
  modelId: string,
): Promise<string | null> {
  let exe = findOllamaExe();
  if (exe) {
    onProgress({
      modelId,
      stage: "manager",
      pct: 100,
      phase: "ready",
      detail: "Ollama runtime ready.",
    });
  } else if (process.platform === "win32") {
    onProgress({
      modelId,
      stage: "manager",
      pct: 10,
      phase: "installing",
      detail: "Installing Ollama via winget…",
    });
    let sec = 0;
    const hb = setInterval(() => {
      sec += 2;
      onProgress({
        modelId,
        stage: "manager",
        pct: Math.min(85, 15 + sec * 2),
        phase: "downloading",
        detail: `Installing Ollama runtime via winget (${sec}s elapsed)…`,
      });
    }, 2000);
    await new Promise<void>((res) => {
      const w = spawn(
        "winget",
        [
          "install",
          "-e",
          "--id",
          "Ollama.Ollama",
          "--accept-package-agreements",
          "--accept-source-agreements",
          "--silent",
        ],
        { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
      );
      w.stdout?.on("data", (b: Buffer) => {
        const line = b.toString("utf8").trim();
        const m = /(\d{1,3})%/.exec(line);
        if (line) {
          onProgress({
            modelId,
            stage: "manager",
            pct: m ? Math.min(90, Number(m[1])) : 40,
            phase: "downloading",
            detail: line.slice(-120),
          });
        }
      });
      w.on("error", () => res());
      w.on("close", () => res());
    });
    clearInterval(hb);
    exe = findOllamaExe();
    if (!exe) {
      await downloadAndInstallOllamaWin(modelId, onProgress).catch(() => false);
      exe = findOllamaExe();
    }
    if (exe)
      onProgress({
        modelId,
        stage: "manager",
        pct: 100,
        phase: "ready",
        detail: "Ollama installed and ready.",
      });
  }
  if (!exe) return null;
  const up = await fetch("http://127.0.0.1:11434/api/tags")
    .then((r) => r.ok)
    .catch(() => false);
  if (!up) {
    onProgress({
      modelId,
      stage: "manager",
      pct: 100,
      phase: "installing",
      detail: "Starting Ollama server…",
    });
    try {
      spawn(exe, ["serve"], { detached: true, windowsHide: true, stdio: "ignore" }).unref();
      await new Promise((r) => setTimeout(r, 2500));
    } catch {
      /* ignore */
    }
  }
  return exe;
}

/** Install Ollama if missing, start it, and pull `modelId` with stage + % progress bars. */
/** Pulls running now, and the ones the owner asked to cancel. Only pulls this host started are here. */
const installing = new Set<string>();
const activeInstalls = new Map<string, { kill: () => void }>();
const cancelRequests = new Set<string>();

/** Records a running pull's process, so a cancel can stop it. */
export function trackInstall(modelId: string, child: { kill: () => void }): void {
  activeInstalls.set(modelId, child);
}

/** Forgets a pull that has ended, along with any cancel request for it. */
export function untrackInstall(modelId: string): void {
  activeInstalls.delete(modelId);
  installing.delete(modelId);
  cancelRequests.delete(modelId);
}

/** Stops a running install. Nothing is stopped unless this host started the pull. */
export function cancelLocalInstall(modelId: string): { ok: boolean; message: string } {
  if (!installing.has(modelId) && !activeInstalls.has(modelId)) {
    return { ok: false, message: "No install is running for that model." };
  }
  cancelRequests.add(modelId);
  activeInstalls.get(modelId)?.kill();
  return { ok: true, message: `Cancelling ${modelId}…` };
}

/** Installs a model by its Ollama reference. Only a plain tag or an hf.co reference is accepted, and one pull per model. */
export async function installLocalModel(
  modelId: string,
  onProgress: (ev: LocalInstallProgress) => void,
  importFrom: ImportSpec | null = null,
): Promise<{ ok: boolean; message: string }> {
  if (!/^[a-z0-9][a-z0-9._:/-]{0,120}$/i.test(modelId))
    return { ok: false, message: "Invalid model id." };
  if (installing.has(modelId)) return { ok: false, message: `${modelId} is already installing.` };
  installing.add(modelId);
  try {
    return importFrom
      ? await runImport(modelId, importFrom, onProgress)
      : await runInstall(modelId, onProgress);
  } finally {
    untrackInstall(modelId);
  }
}

/**
 * Installs a build Ollama cannot pull by its tag. Its one GGUF file is downloaded from Hugging Face, imported under the
 * reference with the model's chat format, and then deleted, since Ollama keeps its own copy. A cancel stops the download
 * or the import. A file already downloaded in full is reused, so a retry does not fetch it again.
 */
async function runImport(
  modelId: string,
  spec: ImportSpec,
  onProgress: (ev: LocalInstallProgress) => void,
): Promise<{ ok: boolean; message: string }> {
  const fail = (msg: string) => {
    onProgress({ modelId, stage: "model", pct: 0, phase: "error", detail: msg });
    return { ok: false, message: msg };
  };
  const cancelled = () => {
    onProgress({ modelId, stage: "model", pct: 0, phase: "error", detail: "Cancelled." });
    return { ok: false, message: `${modelId} install cancelled.` };
  };
  onProgress({
    modelId,
    stage: "manager",
    pct: 2,
    phase: "downloading",
    detail: "Checking Ollama runtime…",
  });
  const exe = await ensureOllamaReady(onProgress, modelId);
  if (!exe) {
    const msg = "Could not install Ollama automatically. Download from https://ollama.com/download";
    onProgress({ modelId, stage: "manager", pct: 0, phase: "error", detail: msg });
    return { ok: false, message: msg };
  }
  if (cancelRequests.has(modelId)) return cancelled();

  let file: RepoFile | null;
  try {
    file = pickSingleGguf(await listRepoFiles(spec.repo), spec.quant);
  } catch (err) {
    return fail(`Could not read ${spec.repo} on Hugging Face: ${(err as Error).message}`);
  }
  if (!file) return fail(`${spec.repo} has no single ${spec.quant} GGUF file to import.`);
  if (spec.bytes > 0 && Math.abs(file.size - spec.bytes) > spec.bytes * 0.01) {
    return fail(
      `${file.path} is ${file.size} bytes, not the ${spec.bytes} the list was built from. Refresh the Legs sheet.`,
    );
  }

  const dir = join(irisHome(), "model-imports");
  mkdirSync(dir, { recursive: true });
  const name = importFileName(spec.repo, spec.quant);
  const gguf = join(dir, name);
  const modelfile = join(dir, `${name}.Modelfile`);

  if (!(existsSync(gguf) && statSync(gguf).size === file.size)) {
    const part = `${gguf}.part`;
    const ac = new AbortController();
    trackInstall(modelId, { kill: () => ac.abort() });
    const listed = file;
    try {
      await downloadFile(resolveUrl(spec.repo, listed.path), part, {
        signal: ac.signal,
        onBytes: (got, total) => {
          const size = total || listed.size;
          const pct = Math.min(88, 2 + Math.round((got / size) * 86));
          onProgress({
            modelId,
            stage: "model",
            pct,
            phase: "downloading",
            detail: `Downloading ${listed.path}: ${(got / 1e9).toFixed(2)} of ${(size / 1e9).toFixed(2)} GB`,
          });
        },
      });
      renameSync(part, gguf);
    } catch (err) {
      rmSync(part, { force: true });
      return cancelRequests.has(modelId)
        ? cancelled()
        : fail(`Download failed: ${(err as Error).message}`);
    }
  }
  if (cancelRequests.has(modelId)) return cancelled();

  writeFileSync(modelfile, modelfileFor(spec.repo, gguf));
  onProgress({
    modelId,
    stage: "model",
    pct: 90,
    phase: "installing",
    detail: "Importing into Ollama…",
  });
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { ok: boolean; message: string }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    const child = spawn(exe, ["create", modelId, "-f", modelfile], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    trackInstall(modelId, child);
    let tail = "";
    const ansiRe = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");
    const onData = (buf: Buffer) => {
      const clean = buf.toString("utf8").replace(ansiRe, "").trim();
      if (!clean) return;
      tail = clean.slice(-160);
      onProgress({ modelId, stage: "model", pct: 95, phase: "installing", detail: tail });
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.on("error", (err) => finish(fail(`Ollama import failed: ${err.message}`)));
    child.on("close", (code) => {
      if (cancelRequests.has(modelId)) return finish(cancelled());
      if (code === 0) {
        rmSync(gguf, { force: true });
        rmSync(modelfile, { force: true });
        onProgress({
          modelId,
          stage: "model",
          pct: 100,
          phase: "ready",
          detail: `${modelId} installed and ready.`,
        });
        return finish({ ok: true, message: `${modelId} installed.` });
      }
      finish(fail(tail || `Exited with code ${code}`));
    });
  });
}

async function runInstall(
  modelId: string,
  onProgress: (ev: LocalInstallProgress) => void,
): Promise<{ ok: boolean; message: string }> {
  onProgress({
    modelId,
    stage: "manager",
    pct: 2,
    phase: "downloading",
    detail: "Checking Ollama runtime…",
  });
  const exe = await ensureOllamaReady(onProgress, modelId);
  if (!exe) {
    const msg = "Could not install Ollama automatically. Download from https://ollama.com/download";
    onProgress({ modelId, stage: "manager", pct: 0, phase: "error", detail: msg });
    return { ok: false, message: msg };
  }
  if (cancelRequests.has(modelId)) {
    onProgress({ modelId, stage: "model", pct: 0, phase: "error", detail: "Cancelled." });
    return { ok: false, message: `${modelId} install cancelled.` };
  }
  return new Promise((resolve) => {
    let settled = false;
    onProgress({
      modelId,
      stage: "model",
      pct: 2,
      phase: "downloading",
      detail: `Starting download for ${modelId}…`,
    });
    const child = spawn(exe, ["pull", modelId], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    trackInstall(modelId, child);
    let tail = "";
    const ansiRe = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");
    const onData = (buf: Buffer) => {
      const clean = buf.toString("utf8").replace(ansiRe, "").trim();
      if (!clean) return;
      tail = clean.slice(-160);
      const m = /(\d{1,3})%/.exec(clean);
      const pct = m ? Math.min(99, Number(m[1])) : /verifying|writing/i.test(clean) ? 95 : 15;
      onProgress({
        modelId,
        stage: "model",
        pct,
        phase: /verifying|writing|success/i.test(clean) ? "installing" : "downloading",
        detail: tail,
      });
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      onProgress({ modelId, stage: "model", pct: 0, phase: "error", detail: err.message });
      resolve({ ok: false, message: `Ollama pull failed: ${err.message}` });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      if (cancelRequests.has(modelId)) {
        onProgress({ modelId, stage: "model", pct: 0, phase: "error", detail: "Cancelled." });
        resolve({ ok: false, message: `${modelId} install cancelled.` });
        return;
      }
      if (code === 0) {
        onProgress({
          modelId,
          stage: "model",
          pct: 100,
          phase: "ready",
          detail: `${modelId} installed and ready.`,
        });
        resolve({ ok: true, message: `${modelId} installed.` });
      } else {
        const msg = tail || `Exited with code ${code}`;
        onProgress({ modelId, stage: "model", pct: 0, phase: "error", detail: msg });
        resolve({ ok: false, message: msg });
      }
    });
  });
}

/** Remove a pulled model with `ollama rm`. Only plain Ollama tags are accepted, never a path or flag. */
export async function uninstallLocalModel(
  modelId: string,
): Promise<{ ok: boolean; message: string }> {
  if (!/^[a-z0-9][a-z0-9._:/-]{0,120}$/i.test(modelId)) {
    return { ok: false, message: "Invalid model id." };
  }
  const exe = findOllamaExe();
  if (!exe) return { ok: false, message: "Ollama is not installed." };
  return new Promise((resolve) => {
    const child = spawn(exe, ["rm", modelId], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let tail = "";
    const grab = (buf: Buffer) => {
      const text = buf.toString("utf8").trim();
      if (text) tail = text.slice(-200);
    };
    child.stdout?.on("data", grab);
    child.stderr?.on("data", grab);
    child.on("error", (err) => resolve({ ok: false, message: err.message }));
    child.on("close", (code) =>
      resolve(
        code === 0
          ? { ok: true, message: `${modelId} removed.` }
          : { ok: false, message: tail || `Exited with code ${code}` },
      ),
    );
  });
}
