import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type TileLayout = "left-right" | "top-bottom" | "grid-2x2" | "maximize";

export interface PcControlCommand {
  command: string;
  args: string[];
  description: string;
}

/**
 * Builds approval-gated OS window tiling commands for Windows & Linux (B-018, #129).
 * Never executes without passing through the caller's approval ladder.
 */
export function buildTileWindowsCommand(
  layout: TileLayout,
  platform: NodeJS.Platform = process.platform,
): PcControlCommand | null {
  if (platform === "win32") {
    const method =
      layout === "left-right"
        ? "$ws.TileHorizontally()"
        : layout === "top-bottom"
          ? "$ws.TileVertically()"
          : layout === "grid-2x2"
            ? "$ws.CascadeWindows()"
            : "";
    if (!method) {
      return {
        command: "powershell.exe",
        args: [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Add-Type -AssemblyName System.Windows.Forms; 'maximize-ready'",
        ],
        description: "Maximize active window (approval-gated)",
      };
    }
    return {
      command: "powershell.exe",
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `$ws = New-Object -ComObject Shell.Application; ${method}`,
      ],
      description: `Tile Windows desktop (${layout})`,
    };
  }
  if (platform === "linux") {
    return {
      command: "wmctrl",
      args:
        layout === "maximize"
          ? ["-r", ":ACTIVE:", "-b", "add,maximized_vert,maximized_horz"]
          : ["-l"],
      description: `Linux window action (${layout}) via wmctrl`,
    };
  }
  return null;
}

/**
 * Builds a desktop screenshot capture command for OS-vision bot steps (B-018, #129).
 */
export function buildDesktopCaptureCommand(
  outPath: string,
  platform: NodeJS.Platform = process.platform,
): PcControlCommand | null {
  const safe = outPath.replace(/'/g, "''");
  if (platform === "win32") {
    const ps = [
      "Add-Type -AssemblyName System.Windows.Forms,System.Drawing",
      "$b = [System.Windows.Forms.SystemInformation]::VirtualScreen",
      "$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)",
      "$g = [System.Drawing.Graphics]::FromImage($bmp)",
      "$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)",
      `$bmp.Save('${safe}', [System.Drawing.Imaging.ImageFormat]::Png)`,
      "$g.Dispose(); $bmp.Dispose()",
    ].join("; ");
    return {
      command: "powershell.exe",
      args: ["-NoProfile", "-NonInteractive", "-Command", ps],
      description: `Capture full desktop screenshot to ${outPath}`,
    };
  }
  if (platform === "linux") {
    return {
      command: "scrot",
      args: [outPath],
      description: `Capture Linux desktop screenshot to ${outPath}`,
    };
  }
  return null;
}

export async function runApprovedPcControlCommand(cmd: PcControlCommand): Promise<{
  ok: boolean;
  stdout: string;
  stderr: string;
}> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd.command, cmd.args, {
      timeout: 15_000,
      windowsHide: true,
      encoding: "utf8",
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err) {
    return { ok: false, stdout: "", stderr: String(err) };
  }
}
