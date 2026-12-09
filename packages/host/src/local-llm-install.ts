import { execFileSync, spawn } from "node:child_process";
import { existsSync, createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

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
export async function installLocalModel(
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
