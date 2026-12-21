import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type ExternalVaultProvider = "op" | "bw" | "keepassxc";

/** Build CLI arguments for 1Password (`op`), Bitwarden (`bw`), or KeePassXC (`keepassxc-cli`) (B-019). */
export function buildVaultCliInvocation(
  provider: ExternalVaultProvider,
  item: string,
  field: "username" | "password" | "token",
  dbPath?: string,
): { cmd: string; args: string[] } {
  const safeItem = String(item || "").trim();
  if (provider === "op") {
    const f = field === "token" ? "credential" : field;
    return { cmd: "op", args: ["item", "get", safeItem, "--fields", `label=${f}`, "--reveal"] };
  }
  if (provider === "bw") {
    return { cmd: "bw", args: ["get", field === "password" ? "password" : "item", safeItem] };
  }
  return {
    cmd: "keepassxc-cli",
    args: [
      "show",
      "-a",
      field === "token" ? "Password" : field === "username" ? "UserName" : "Password",
      dbPath || "",
      safeItem,
    ].filter(Boolean),
  };
}

/** Resolve a secret directly from an installed password-manager CLI without logging or returning it to models (B-019). */
export async function resolveExternalVaultSecret(
  provider: ExternalVaultProvider,
  item: string,
  field: "username" | "password" | "token",
  opts?: { dbPath?: string; timeoutMs?: number },
): Promise<string | null> {
  if (!item.trim()) return null;
  const inv = buildVaultCliInvocation(provider, item, field, opts?.dbPath);
  try {
    const { stdout } = await execFileAsync(inv.cmd, inv.args, {
      timeout: opts?.timeoutMs ?? 8_000,
      windowsHide: true,
    });
    const val = String(stdout || "").trim();
    return val || null;
  } catch {
    return null;
  }
}
