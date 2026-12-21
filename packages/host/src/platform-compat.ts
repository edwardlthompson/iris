import { spawn } from "node:child_process";
import { dirname } from "node:path";

/** Cross-platform Python binary resolution (D-006). */
export function pythonCandidates(platform: NodeJS.Platform = process.platform): string[] {
  return platform === "win32" ? ["python", "python3"] : ["python3", "python"];
}

/** Cross-platform OS file-manager reveal command (D-006). */
export function revealPathInFileManager(filePath: string): boolean {
  try {
    if (process.platform === "win32") {
      spawn("explorer.exe", ["/select,", filePath], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", ["-R", filePath], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [dirname(filePath)], { detached: true, stdio: "ignore" }).unref();
    }
    return true;
  } catch {
    return false;
  }
}

/** Platform-appropriate install instructions for Python / voice tools (D-006). */
export function voiceInstallHint(platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32") return "Install Python 3.12 with `winget install Python.Python.3.12`.";
  if (platform === "darwin") return "Install Python 3.12 with `brew install python@3.12`.";
  return "Install Python 3.12 with your package manager (e.g. `apt install python3 python3-venv`).";
}
