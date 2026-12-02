import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addressFileFor, addressKeyFor, openAddress, sealAddress } from "./address.js";
import { sealText } from "./frame.js";

const TOKEN = "0123456789abcdef0123456789abcdef";
const OTHER = "fedcba9876543210fedcba9876543210";
const TUNNEL_URL = "wss://quiet-river-example.trycloudflare.com";

interface AddressVector {
  name: string;
  token: string;
  plaintext: string;
  addressKeyHex: string;
  fileName: string;
  sealedBase64: string;
}

const vectors = JSON.parse(
  readFileSync(new URL("../test/vectors.json", import.meta.url), "utf8"),
) as { addresses: AddressVector[] };

describe("tunnel address: keys and file names (Sprint 26, row 21)", () => {
  it("derives a 32-byte key from the token, and a different key for another token", () => {
    expect(addressKeyFor(TOKEN)).toHaveLength(32);
    expect(Buffer.from(addressKeyFor(TOKEN)).toString("hex")).toBe(
      Buffer.from(addressKeyFor(TOKEN)).toString("hex"),
    );
    expect(Buffer.from(addressKeyFor(TOKEN)).equals(Buffer.from(addressKeyFor(OTHER)))).toBe(false);
  });

  it("names the gist file from the token: stable, one per device, and without the token in it", () => {
    expect(addressFileFor(TOKEN)).toMatch(/^iris-address-[0-9a-f]{24}$/);
    expect(addressFileFor(TOKEN)).toBe(addressFileFor(TOKEN));
    expect(addressFileFor(TOKEN)).not.toBe(addressFileFor(OTHER));
    expect(addressFileFor(TOKEN)).not.toContain(TOKEN);
  });
});

describe("tunnel address: sealing (Sprint 26, row 21)", () => {
  it("opens to the same address under the token it was sealed for", () => {
    const sealed = sealAddress(TOKEN, { url: TUNNEL_URL, ts: 1_790_000_000_000 });
    expect(openAddress(TOKEN, sealed)).toEqual({ url: TUNNEL_URL, ts: 1_790_000_000_000 });
  });

  it("carries a withdrawal as a null URL", () => {
    expect(openAddress(TOKEN, sealAddress(TOKEN, { url: null, ts: 5 }))).toEqual({
      url: null,
      ts: 5,
    });
  });

  it("does not open under another device's token", () => {
    expect(openAddress(OTHER, sealAddress(TOKEN, { url: TUNNEL_URL, ts: 1 }))).toBeNull();
  });

  it("refuses a changed byte, and a payload that is too short or not base64", () => {
    const bytes = Buffer.from(sealAddress(TOKEN, { url: TUNNEL_URL, ts: 1 }), "base64");
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0x01;
    expect(openAddress(TOKEN, bytes.toString("base64"))).toBeNull();
    expect(openAddress(TOKEN, "AAAA")).toBeNull();
    expect(openAddress(TOKEN, "")).toBeNull();
  });

  it("refuses a sealed payload that is not a well-formed address", () => {
    const key = addressKeyFor(TOKEN);
    const sealedJson = (text: string) => Buffer.from(sealText(key, text)).toString("base64");
    expect(openAddress(TOKEN, sealedJson(JSON.stringify({ x: 1 })))).toBeNull();
    expect(openAddress(TOKEN, sealedJson(JSON.stringify({ url: 7, ts: 1 })))).toBeNull();
    expect(openAddress(TOKEN, sealedJson(JSON.stringify({ url: TUNNEL_URL })))).toBeNull();
    expect(openAddress(TOKEN, sealedJson("not json"))).toBeNull();
  });

  it("never carries the URL in clear text", () => {
    const sealed = sealAddress(TOKEN, { url: TUNNEL_URL, ts: 9 });
    expect(sealed).not.toContain(TUNNEL_URL);
    expect(Buffer.from(sealed, "base64").toString("latin1")).not.toContain(TUNNEL_URL);
  });

  it("uses a fresh nonce each time, so the same address is never the same bytes twice", () => {
    expect(sealAddress(TOKEN, { url: TUNNEL_URL, ts: 1 })).not.toBe(
      sealAddress(TOKEN, { url: TUNNEL_URL, ts: 1 }),
    );
  });
});

describe("tunnel address: shared vectors, Node side (Sprint 26, row 21)", () => {
  it("has the address cases the phone also checks", () => {
    expect(vectors.addresses.map((v) => v.name)).toEqual(["address-up", "address-withdrawn"]);
  });

  for (const v of vectors.addresses) {
    it(`reproduces ${v.name} exactly`, () => {
      expect(Buffer.from(addressKeyFor(v.token)).toString("hex")).toBe(v.addressKeyHex);
      expect(addressFileFor(v.token)).toBe(v.fileName);
      expect(openAddress(v.token, v.sealedBase64)).toEqual(JSON.parse(v.plaintext));
    });
  }
});
