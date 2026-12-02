import { hkdfSync } from "node:crypto";
import { openText, sealText } from "./frame.js";

/** What the host publishes for one device: the tunnel's WebSocket URL (null once withdrawn), and when it was written. */
export interface TunnelAddress {
  url: string | null;
  ts: number;
}

/** Label for the key that seals one device's address. Versioned, so a new format gets a new label. */
const ADDRESS_INFO = "iris-address|v1";
/** Label for the gist file name of one device's address. Its own label, so the name reveals nothing about the key. */
const NAME_INFO = "iris-address-name|v1";

/** The key that seals one device's address: HKDF-SHA256 over the device's token. */
export function addressKeyFor(token: string): Uint8Array {
  return new Uint8Array(
    hkdfSync("sha256", Buffer.from(token, "utf8"), Buffer.alloc(0), ADDRESS_INFO, 32),
  );
}

/** The gist file that holds one device's address. Derived from the token, so the name alone identifies no device. */
export function addressFileFor(token: string): string {
  const name = hkdfSync("sha256", Buffer.from(token, "utf8"), Buffer.alloc(0), NAME_INFO, 12);
  return `iris-address-${Buffer.from(name).toString("hex")}`;
}

/** Seals an address for one device. The result is base64 text, which is what the gist file holds. */
export function sealAddress(token: string, address: TunnelAddress): string {
  return Buffer.from(sealText(addressKeyFor(token), JSON.stringify(address))).toString("base64");
}

/** Opens one device's address. Anything that does not open under this token, or is not an address, is null. */
export function openAddress(token: string, sealed: string): TunnelAddress | null {
  try {
    const parsed = JSON.parse(
      openText(addressKeyFor(token), new Uint8Array(Buffer.from(sealed, "base64"))),
    ) as Partial<TunnelAddress>;
    const urlOk = parsed.url === null || typeof parsed.url === "string";
    if (!urlOk || typeof parsed.ts !== "number") return null;
    return { url: parsed.url ?? null, ts: parsed.ts };
  } catch {
    return null;
  }
}
