import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type ComputerActionInput = {
  action: "screenshot" | "click" | "type" | "scroll";
  x?: number | undefined;
  y?: number | undefined;
  text?: string | undefined;
  delta?: number | undefined;
  /** Must be true only after explicit owner approval (or Turbo override). */
  approved?: boolean | undefined;
};

/**
 * Local desktop GUI Computer Use helper (A-061).
 * Screenshots are read-only; mouse/keyboard actions ALWAYS require `approved: true`.
 */
export async function runComputerAction(input: ComputerActionInput): Promise<{
  ok: boolean;
  screenshotPath?: string;
  message: string;
}> {
  if (process.platform !== "win32") {
    return {
      ok: false,
      message: "Local GUI computer actions currently implement the Windows Win32 bridge only.",
    };
  }
  if (input.action === "screenshot") {
    const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "browser-shots");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `desktop-${Date.now()}.png`);
    const escaped = file.replace(/'/g, "''");
    const ps = [
      "Add-Type -AssemblyName System.Windows.Forms,System.Drawing",
      "$b = [System.Windows.Forms.SystemInformation]::VirtualScreen",
      "$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)",
      "$g = [System.Drawing.Graphics]::FromImage($bmp)",
      "$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)",
      `$bmp.Save('${escaped}', [System.Drawing.Imaging.ImageFormat]::Png)`,
      "$g.Dispose(); $bmp.Dispose()",
    ].join("; ");
    await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], {
      windowsHide: true,
      timeout: 15_000,
    });
    return { ok: true, screenshotPath: file, message: `Captured desktop screenshot: ${file}` };
  }
  if (!input.approved) {
    return {
      ok: false,
      message: `Rejected: computer action "${input.action}" requires explicit owner approval.`,
    };
  }
  if (input.action === "click") {
    const x = Math.max(0, Math.round(Number(input.x ?? 0)));
    const y = Math.max(0, Math.round(Number(input.y ?? 0)));
    const ps = [
      'Add-Type -TypeDefinition \'using System; using System.Runtime.InteropServices; public static class M { [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(int f,int dx,int dy,int d,int e); }\'',
      `[void][M]::SetCursorPos(${x},${y})`,
      "[M]::mouse_event(2,0,0,0,0); [M]::mouse_event(4,0,0,0,0)",
    ].join("; ");
    await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], {
      windowsHide: true,
      timeout: 8_000,
    });
    return { ok: true, message: `Clicked (${x}, ${y}).` };
  }
  if (input.action === "type") {
    const raw = String(input.text ?? "").slice(0, 500);
    const b64 = Buffer.from(raw, "utf8").toString("base64");
    const ps = [
      "Add-Type -AssemblyName System.Windows.Forms",
      `$t = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))`,
      "[System.Windows.Forms.SendKeys]::SendWait($t)",
    ].join("; ");
    await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], {
      windowsHide: true,
      timeout: 8_000,
    });
    return { ok: true, message: `Typed ${raw.length} characters.` };
  }
  if (input.action === "scroll") {
    const delta = Math.round(Number(input.delta ?? -240));
    const ps = [
      "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class W { [DllImport(\"user32.dll\")] public static extern void mouse_event(int f,int dx,int dy,int d,int e); }'",
      `[W]::mouse_event(2048,0,0,${delta},0)`,
    ].join("; ");
    await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps], {
      windowsHide: true,
      timeout: 8_000,
    });
    return { ok: true, message: `Scrolled wheel delta ${delta}.` };
  }
  return { ok: false, message: `Unknown computer action: ${String(input.action)}` };
}
