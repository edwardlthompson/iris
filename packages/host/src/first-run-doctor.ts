import { execFileSync } from "node:child_process";

export interface FirstRunCheckItem {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  fix?: string;
}

function hasCli(cmd: string): boolean {
  try {
    execFileSync(process.platform === "win32" ? "where.exe" : "which", [cmd], {
      stdio: "ignore",
      timeout: 2_500,
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

async function pingHttp(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1_200) });
    return res.ok;
  } catch {
    return false;
  }
}

/** First-run diagnostic probe guiding local runtimes, CLIs, and tools in one screen (D-023). */
export async function runFirstRunProbe(): Promise<FirstRunCheckItem[]> {
  const [ollama, lmStudio, comfy] = await Promise.all([
    pingHttp("http://127.0.0.1:11434/api/tags"),
    pingHttp("http://127.0.0.1:1234/v1/models"),
    pingHttp("http://127.0.0.1:8188/system_stats"),
  ]);
  return [
    { id: "node", label: "Node.js", ok: true, detail: process.version },
    {
      id: "python",
      label: "Python 3",
      ok: hasCli("python3") || hasCli("python"),
      detail: hasCli("python3") || hasCli("python") ? "Available" : "Missing",
      fix: "Install Python 3.11+ for PDF/DOCX/code-interpreter tools.",
    },
    {
      id: "git",
      label: "Git",
      ok: hasCli("git"),
      detail: hasCli("git") ? "Available" : "Missing",
      fix: "Install Git from git-scm.com.",
    },
    {
      id: "gh",
      label: "GitHub CLI (gh)",
      ok: hasCli("gh"),
      detail: hasCli("gh") ? "Available" : "Optional",
      fix: "Install gh and run `gh auth login` for PR/CI workflows.",
    },
    {
      id: "ollama",
      label: "Ollama (:11434)",
      ok: ollama,
      detail: ollama ? "Running" : "Not running",
      fix: "Install Ollama or start `ollama serve` for free local models.",
    },
    {
      id: "lmstudio",
      label: "LM Studio (:1234)",
      ok: lmStudio,
      detail: lmStudio ? "Running" : "Optional",
    },
    {
      id: "comfyui",
      label: "ComfyUI (:8188)",
      ok: comfy,
      detail: comfy ? "Running" : "Optional",
      fix: "Start ComfyUI for local image generation.",
    },
    {
      id: "ffmpeg",
      label: "ffmpeg",
      ok: hasCli("ffmpeg"),
      detail: hasCli("ffmpeg") ? "Available" : "Optional",
      fix: "Install ffmpeg for video keyframe ingestion.",
    },
    {
      id: "whisper",
      label: "whisper-cli",
      ok: hasCli("whisper-cli") || hasCli("whisper-cpp"),
      detail: hasCli("whisper-cli") || hasCli("whisper-cpp") ? "Available" : "Optional",
    },
    {
      id: "piper",
      label: "Piper TTS",
      ok: hasCli("piper"),
      detail: hasCli("piper") ? "Available" : "Optional",
    },
    {
      id: "docker",
      label: "Docker Sandbox",
      ok: hasCli("docker"),
      detail: hasCli("docker") ? "Available" : "Optional",
    },
  ];
}
