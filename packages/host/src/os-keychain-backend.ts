import { execFileSync } from "node:child_process";

export type OsKeychainBackend = "dpapi" | "macos-keychain" | "libsecret" | "none";

/** Detect the best available native OS secret-protection backend (D-012, X-022). */
export function detectOsKeychainBackend(): OsKeychainBackend {
  if (process.env.VITEST) return "none";
  if (process.platform === "win32") return "dpapi";
  if (process.platform === "darwin") {
    try {
      execFileSync("which", ["security"], { stdio: "ignore", timeout: 1_500 });
      return "macos-keychain";
    } catch {
      return "none";
    }
  }
  if (process.platform === "linux") {
    try {
      execFileSync("which", ["secret-tool"], { stdio: "ignore", timeout: 1_500 });
      return "libsecret";
    } catch {
      return "none";
    }
  }
  return "none";
}

/**
 * Seal a secret using native OS keychain protection (Windows DPAPI, macOS Keychain, Linux libsecret).
 * Returns null when no OS backend is available (callers fall back to AES-256-GCM / hex).
 */
export function protectWithNativeOs(plaintext: string, label = "iris-secret"): string | null {
  const backend = detectOsKeychainBackend();
  const safeLabel = String(label || "iris-secret")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 64);
  if (backend === "dpapi") {
    try {
      const b64 = Buffer.from(plaintext, "utf8").toString("base64");
      const ps = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String('${b64}'); $e=[System.Security.Cryptography.ProtectedData]::Protect($b,$null,'CurrentUser'); [Convert]::ToBase64String($e)`;
      const out = execFileSync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps],
        {
          windowsHide: true,
          timeout: 5_000,
          encoding: "utf8",
        },
      ).trim();
      return out ? `dpapi-v1:${out}` : null;
    } catch {
      return null;
    }
  }
  if (backend === "macos-keychain") {
    try {
      execFileSync(
        "security",
        [
          "add-generic-password",
          "-U",
          "-s",
          "com.edwardlthompson.iris",
          "-a",
          safeLabel,
          "-w",
          plaintext,
        ],
        { stdio: "ignore", timeout: 5_000 },
      );
      return `keychain-v1:${safeLabel}`;
    } catch {
      return null;
    }
  }
  if (backend === "libsecret") {
    try {
      execFileSync(
        "secret-tool",
        ["store", "--label", `Iris ${safeLabel}`, "app", "iris", "key", safeLabel],
        { input: plaintext, stdio: ["pipe", "ignore", "ignore"], timeout: 5_000 },
      );
      return `libsecret-v1:${safeLabel}`;
    } catch {
      return null;
    }
  }
  return null;
}

/** Unseal a value produced by `protectWithNativeOs`. Returns null if prefix is not native OS. */
export function unprotectWithNativeOs(payload: string): string | null {
  if (payload.startsWith("dpapi-v1:") && process.platform === "win32") {
    const b64 = payload.slice("dpapi-v1:".length);
    const ps = `Add-Type -AssemblyName System.Security; $e=[Convert]::FromBase64String('${b64}'); $b=[System.Security.Cryptography.ProtectedData]::Unprotect($e,$null,'CurrentUser'); [Convert]::ToBase64String($b)`;
    const out = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps],
      {
        windowsHide: true,
        timeout: 5_000,
        encoding: "utf8",
      },
    ).trim();
    return Buffer.from(out, "base64").toString("utf8");
  }
  if (payload.startsWith("keychain-v1:") && process.platform === "darwin") {
    const safeLabel = payload.slice("keychain-v1:".length);
    return execFileSync(
      "security",
      ["find-generic-password", "-s", "com.edwardlthompson.iris", "-a", safeLabel, "-w"],
      { encoding: "utf8", timeout: 5_000 },
    ).trim();
  }
  if (payload.startsWith("libsecret-v1:") && process.platform === "linux") {
    const safeLabel = payload.slice("libsecret-v1:".length);
    return execFileSync("secret-tool", ["lookup", "app", "iris", "key", safeLabel], {
      encoding: "utf8",
      timeout: 5_000,
    }).trim();
  }
  return null;
}
