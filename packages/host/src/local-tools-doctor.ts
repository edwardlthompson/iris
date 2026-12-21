import { execFileSync } from "node:child_process";

export interface LocalToolStatus {
  id: "docker" | "whisper" | "piper" | "ffmpeg" | "wmctrl" | "scrot";
  label: string;
  gapId: string;
  buildPlanRow: string;
  installed: boolean;
  binary: string;
  version: string;
  installHint: string;
}

const TOOL_SPECS: Array<{
  id: LocalToolStatus["id"];
  label: string;
  gapId: string;
  buildPlanRow: string;
  candidates: string[];
  winHint: string;
  linuxHint: string;
}> = [
  {
    id: "docker",
    label: "Docker Sandbox Runtime",
    gapId: "B-017",
    buildPlanRow: "#128",
    candidates: ["docker"],
    winHint: "winget install Docker.DockerDesktop",
    linuxHint: "sudo apt-get install -y docker.io",
  },
  {
    id: "whisper",
    label: "Whisper Local STT",
    gapId: "B-026",
    buildPlanRow: "#131",
    candidates: ["whisper-cli", "whisper"],
    winHint: "winget install GeorgiGerganov.WhisperCpp (or pip install openai-whisper)",
    linuxHint: "pip install openai-whisper  # or build whisper.cpp",
  },
  {
    id: "piper",
    label: "Piper Local TTS",
    gapId: "B-027",
    buildPlanRow: "#132",
    candidates: ["piper"],
    winHint: "pip install piper-tts",
    linuxHint: "pip install piper-tts",
  },
  {
    id: "ffmpeg",
    label: "ffmpeg Media & Video Ingest",
    gapId: "B-028",
    buildPlanRow: "#133",
    candidates: ["ffmpeg"],
    winHint: "winget install Gyan.FFmpeg",
    linuxHint: "sudo apt-get install -y ffmpeg",
  },
  {
    id: "wmctrl",
    label: "Linux Window Control (wmctrl)",
    gapId: "B-018",
    buildPlanRow: "#129",
    candidates: ["wmctrl"],
    winHint: "Built-in via PowerShell Shell.Application",
    linuxHint: "sudo apt-get install -y wmctrl",
  },
  {
    id: "scrot",
    label: "Linux Desktop Capture (scrot)",
    gapId: "B-018",
    buildPlanRow: "#129",
    candidates: ["scrot"],
    winHint: "Built-in via PowerShell System.Drawing",
    linuxHint: "sudo apt-get install -y scrot",
  },
];

export function probeLocalBotTools(
  platform: NodeJS.Platform = process.platform,
  execFn: typeof execFileSync = execFileSync,
): LocalToolStatus[] {
  return TOOL_SPECS.map((spec) => {
    let installed = false;
    let foundBin = spec.candidates[0]!;
    let version = "";
    for (const bin of spec.candidates) {
      try {
        const out = String(
          execFn(bin, ["--version"], {
            encoding: "utf8",
            timeout: 2500,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"],
          }),
        );
        installed = true;
        foundBin = bin;
        version = out.split(/\r?\n/)[0]?.slice(0, 80) || "installed";
        break;
      } catch {
        /* try next candidate */
      }
    }
    return {
      id: spec.id,
      label: spec.label,
      gapId: spec.gapId,
      buildPlanRow: spec.buildPlanRow,
      installed,
      binary: foundBin,
      version,
      installHint: platform === "win32" ? spec.winHint : spec.linuxHint,
    };
  });
}
