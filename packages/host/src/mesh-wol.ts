import { execFile } from "node:child_process";
import { createSocket } from "node:dgram";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface TailscaleMeshStatus {
  installed: boolean;
  online: boolean;
  selfIp?: string | undefined;
  magicDns?: string | undefined;
  peerCount: number;
}

/** Detect local Tailscale mesh IP, MagicDNS name, and connected peers. */
export async function detectTailscaleMesh(): Promise<TailscaleMeshStatus> {
  try {
    const { stdout } = await execFileAsync("tailscale", ["status", "--json"], {
      windowsHide: true,
      timeout: 4_000,
    });
    const parsed = JSON.parse(stdout) as {
      BackendState?: string;
      Self?: { TailscaleIPs?: string[]; DNSName?: string };
      Peer?: Record<string, unknown>;
    };
    return {
      installed: true,
      online: parsed.BackendState === "Running",
      selfIp: parsed.Self?.TailscaleIPs?.[0],
      magicDns: parsed.Self?.DNSName?.replace(/\.$/, ""),
      peerCount: Object.keys(parsed.Peer || {}).length,
    };
  } catch {
    return { installed: false, online: false, peerCount: 0 };
  }
}

/** Send a UDP Wake-on-LAN magic packet (FF*6 + MAC*16) to wake a sleeping PC. */
export function sendWakeOnLan(
  macAddress: string,
  broadcastIp = "255.255.255.255",
  port = 9,
): Promise<{ ok: boolean; message: string }> {
  const hex = String(macAddress || "").replace(/[^0-9a-f]/gi, "");
  if (hex.length !== 12) {
    return Promise.resolve({ ok: false, message: "Invalid MAC address (expected 12 hex digits)." });
  }
  const macBytes = Buffer.from(hex, "hex");
  const packet = Buffer.alloc(102, 0xff);
  for (let i = 1; i <= 16; i++) macBytes.copy(packet, i * 6);
  return new Promise((res) => {
    const sock = createSocket("udp4");
    sock.once("error", (err) => {
      sock.close();
      res({ ok: false, message: `WOL failed: ${err.message}` });
    });
    sock.bind(0, () => {
      sock.setBroadcast(true);
      sock.send(packet, 0, packet.length, port, broadcastIp, (err) => {
        sock.close();
        res(
          err
            ? { ok: false, message: `WOL failed: ${err.message}` }
            : { ok: true, message: `Sent Wake-on-LAN packet to ${macAddress}` },
        );
      });
    });
  });
}
