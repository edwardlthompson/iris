import { spawn } from "node:child_process";
import { createDecipheriv } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const PREFIX = "cursor-safe-storage:v1:";

/** True when Cursor encrypted the token at rest (Windows Electron safeStorage). */
export function isCursorSafeStorage(value: string): boolean {
  return value.startsWith(PREFIX);
}

function localStatePathFromDb(dbPath: string): string {
  // …/Cursor/User/globalStorage/state.vscdb → …/Cursor/Local State
  return join(dirname(dirname(dirname(dbPath))), "Local State");
}

function unprotectDpapi(blob: Buffer): Promise<Buffer> {
  const b64 = blob.toString("base64");
  const script = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    "$b64=[Console]::In.ReadToEnd().Trim()",
    "$b=[Convert]::FromBase64String($b64)",
    "$p=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Convert]::ToBase64String($p)",
  ].join("; ");
  return new Promise((resolve, reject) => {
    const ps = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script],
      {
        windowsHide: true,
      },
    );
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    ps.stdout.on("data", (d: Buffer) => out.push(d));
    ps.stderr.on("data", (d: Buffer) => err.push(d));
    ps.on("error", reject);
    ps.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error(`DPAPI failed (${code}): ${Buffer.concat(err).toString("utf8").slice(0, 200)}`),
        );
        return;
      }
      const text = Buffer.concat(out).toString("utf8").trim().replace(/\r?\n/g, "");
      if (!text) {
        reject(new Error("DPAPI returned empty"));
        return;
      }
      resolve(Buffer.from(text, "base64"));
    });
    ps.stdin.write(b64);
    ps.stdin.end();
  });
}

async function chromiumOsCryptKey(localStatePath: string): Promise<Buffer> {
  const raw = JSON.parse(readFileSync(localStatePath, "utf8")) as {
    os_crypt?: { encrypted_key?: string };
  };
  const enc = raw.os_crypt?.encrypted_key;
  if (!enc) throw new Error("Local State missing os_crypt.encrypted_key");
  const wrapped = Buffer.from(enc, "base64");
  if (wrapped.subarray(0, 5).toString("utf8") !== "DPAPI") {
    throw new Error("encrypted_key missing DPAPI prefix");
  }
  return unprotectDpapi(wrapped.subarray(5));
}

/**
 * Decrypt a `cursor-safe-storage:v1:` blob using Cursor's Chromium os_crypt key (DPAPI on Windows).
 * Returns plaintext JWT, the original value if not encrypted, or null on failure.
 */
export async function decryptCursorSafeStorage(
  value: string,
  dbPath: string,
): Promise<string | null> {
  if (!isCursorSafeStorage(value)) return value;
  if (process.platform !== "win32") return null;
  const localState = localStatePathFromDb(dbPath);
  if (!existsSync(localState)) return null;
  try {
    const key = await chromiumOsCryptKey(localState);
    const payload = Buffer.from(value.slice(PREFIX.length), "base64");
    if (payload.subarray(0, 3).toString("utf8") !== "v10" || payload.length < 3 + 12 + 16) {
      return null;
    }
    const nonce = payload.subarray(3, 15);
    const tag = payload.subarray(payload.length - 16);
    const data = payload.subarray(15, payload.length - 16);
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]);
    return plain.toString("utf8");
  } catch {
    return null;
  }
}
