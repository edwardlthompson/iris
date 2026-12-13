import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addressFileFor,
  addressKeyFor,
  addressRung,
  createGistPoller,
  etagForBuild,
  fetchGistAddress,
  newerAddress,
  openAddress,
  refreshDelayMs,
  withTunnelRung,
} from "../www/tunnel-address.js";
import { sealText } from "../www/secure-channel.js";

interface AddressVector {
  name: string;
  token: string;
  plaintext: string;
  addressKeyHex: string;
  fileName: string;
  sealedBase64: string;
}

const vectors = JSON.parse(
  readFileSync(new URL("../../../packages/relay-core/test/vectors.json", import.meta.url), "utf8"),
) as { addresses: AddressVector[] };

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const vector = (name: string): AddressVector => {
  const found = vectors.addresses.find((v) => v.name === name);
  if (!found) throw new Error(`no vector ${name}`);
  return found;
};
const UP = vector("address-up");
const WITHDRAWN = vector("address-withdrawn");
const OTHER = "fedcba9876543210fedcba9876543210";
const GIST = "0123456789abcdef0123456789abcdef";
const LAN = { rung: "lan", ws: "ws://10.0.0.7:7842" };
const CUSTOM = { rung: "custom-tunnel", ws: "wss://b.example/iris" };

describe("the sealed address matches the shared vectors (Sprint 26, row 22)", () => {
  for (const v of vectors.addresses) {
    it(`reproduces ${v.name} exactly`, () => {
      expect(hex(addressKeyFor(v.token))).toBe(v.addressKeyHex);
      expect(addressFileFor(v.token)).toBe(v.fileName);
      expect(openAddress(v.token, v.sealedBase64)).toEqual(JSON.parse(v.plaintext));
    });
  }
});

describe("openAddress refuses what it should not open", () => {
  it("refuses an address under another device's token, and a changed byte", () => {
    expect(openAddress(OTHER, UP.sealedBase64)).toBeNull();
    const bytes = Buffer.from(UP.sealedBase64, "base64");
    bytes[bytes.length - 1] ^= 0x01;
    expect(openAddress(UP.token, bytes.toString("base64"))).toBeNull();
  });

  it("refuses text that is not base64, and an empty payload", () => {
    expect(openAddress(UP.token, "%%%not-base64%%%")).toBeNull();
    expect(openAddress(UP.token, "")).toBeNull();
  });

  it("refuses a sealed payload that is not a well-formed address", () => {
    const key = addressKeyFor(OTHER);
    const sealedJson = (text: string) => Buffer.from(sealText(key, text)).toString("base64");
    expect(openAddress(OTHER, sealedJson('{"x":1}'))).toBeNull();
    expect(openAddress(OTHER, sealedJson('{"url":7,"ts":1}'))).toBeNull();
    expect(openAddress(OTHER, sealedJson('{"url":"wss://a.example"}'))).toBeNull();
    expect(openAddress(OTHER, sealedJson("not json"))).toBeNull();
  });
});

describe("newerAddress keeps the newest address seen (Sprint 26, row 22)", () => {
  it("never lets an older sealed address replace a newer one", () => {
    const old = { url: "wss://old.example", ts: 100 };
    const fresh = { url: "wss://new.example", ts: 200 };
    expect(newerAddress(null, fresh)).toBe(fresh);
    expect(newerAddress(fresh, old)).toBe(fresh);
    expect(newerAddress(old, fresh)).toBe(fresh);
    expect(newerAddress(fresh, null)).toBe(fresh);
    expect(newerAddress(null, null)).toBeNull();
  });

  it("takes a candidate with the same timestamp, so a failed connect is tried again", () => {
    const seen = { url: "wss://same.example", ts: 100 };
    expect(newerAddress(seen, { url: "wss://same.example", ts: 100 })).toEqual({
      url: "wss://same.example",
      ts: 100,
    });
  });
});

describe("the wait between gist checks (Sprint 26, row 22)", () => {
  it("doubles from 30 s and stops at 2 min", () => {
    expect([0, 1, 2, 3, 9].map(refreshDelayMs)).toEqual([
      30_000, 60_000, 120_000, 120_000, 120_000,
    ]);
  });

  it("is due at once, waits longer each time nothing changes, and is due at once after progress", () => {
    let t = 1_000;
    const poller = createGistPoller({ now: () => t });
    expect(poller.due()).toBe(true);
    poller.noteNoProgress();
    t += 29_999;
    expect(poller.due()).toBe(false);
    t += 1;
    expect(poller.due()).toBe(true);
    poller.noteNoProgress();
    t += 59_999;
    expect(poller.due()).toBe(false);
    t += 1;
    expect(poller.due()).toBe(true);
    poller.noteNoProgress();
    poller.noteNoProgress();
    t += 120_000;
    expect(poller.due()).toBe(true);
    poller.noteProgress();
    expect(poller.due()).toBe(true);
  });
});

describe("the saved rungs follow the address (Sprint 26, row 22)", () => {
  it("makes the address the cf-tunnel rung, keeps the other rungs, and drops the rung when withdrawn", () => {
    const rungs = [LAN, { rung: "cf-tunnel", ws: "wss://old.trycloudflare.com/" }, CUSTOM];
    const next = { rung: "cf-tunnel", ws: "wss://new.trycloudflare.com/" };
    expect(withTunnelRung(rungs, next)).toEqual([LAN, CUSTOM, next]);
    expect(withTunnelRung(rungs, null)).toEqual([LAN, CUSTOM]);
  });

  it("reads an address as a cf-tunnel rung only when it is a wss:// address", () => {
    expect(addressRung(openAddress(UP.token, UP.sealedBase64))).toEqual({
      rung: "cf-tunnel",
      ws: "wss://quiet-river-example.trycloudflare.com",
    });
    expect(addressRung({ url: null, ts: 1 })).toBeNull();
    expect(addressRung({ url: "ws://10.0.0.7:7842", ts: 1 })).toBeNull();
  });
});

describe("fetchGistAddress reads this device's file from the secret gist (Sprint 26, row 22)", () => {
  /** A minimal fetch response: the status, the ETag header, and the JSON body. */
  function response(status: number, body?: unknown, etag?: string) {
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: { get: (name: string) => (name.toLowerCase() === "etag" ? (etag ?? null) : null) },
      json: async () => body,
    };
  }

  /** A fake fetch that answers once and records the request. */
  function fakeFetch(answer: () => unknown) {
    const calls: Array<{ url: string; init: { headers?: Record<string, string> } }> = [];
    const fn = async (url: string, init: { headers?: Record<string, string> }) => {
      calls.push({ url, init });
      const out = answer();
      if (out instanceof Error) throw out;
      return out as ReturnType<typeof response>;
    };
    return { fn, calls };
  }

  const gistWith = (fileName: string, content: string) => ({
    id: GIST,
    files: { [fileName]: { content, truncated: false } },
  });

  it("returns the address and the ETag from the device's own file, asking for the gist by ID", async () => {
    const { fn, calls } = fakeFetch(() =>
      response(200, gistWith(UP.fileName, UP.sealedBase64), '"v1"'),
    );
    const result = await fetchGistAddress({ gistId: GIST, token: UP.token, fetchFn: fn });
    expect(result).toEqual({
      status: "ok",
      address: { url: "wss://quiet-river-example.trycloudflare.com", ts: 1_790_000_000_000 },
      etag: '"v1"',
    });
    expect(calls[0]!.url).toBe(`https://api.github.com/gists/${GIST}`);
  });

  it("revalidates with If-None-Match, and reports an unchanged gist on 304", async () => {
    const { fn, calls } = fakeFetch(() => response(304));
    const result = await fetchGistAddress({
      gistId: GIST,
      token: UP.token,
      etag: '"v1"',
      fetchFn: fn,
    });
    expect(result).toEqual({ status: "unchanged", etag: '"v1"' });
    expect(calls[0]!.init.headers?.["If-None-Match"]).toBe('"v1"');
  });

  it("reports a missing gist, and a missing file for this device, as missing", async () => {
    expect(
      await fetchGistAddress({
        gistId: GIST,
        token: UP.token,
        fetchFn: fakeFetch(() => response(404)).fn,
      }),
    ).toEqual({ status: "missing" });
    expect(
      await fetchGistAddress({
        gistId: GIST,
        token: OTHER,
        fetchFn: fakeFetch(() => response(200, gistWith(UP.fileName, UP.sealedBase64))).fn,
      }),
    ).toEqual({ status: "missing" });
  });

  it("reports an error for a server failure, a network failure, and a file that does not open", async () => {
    expect(
      (
        await fetchGistAddress({
          gistId: GIST,
          token: UP.token,
          fetchFn: fakeFetch(() => response(500)).fn,
        })
      ).status,
    ).toBe("error");
    expect(
      (
        await fetchGistAddress({
          gistId: GIST,
          token: UP.token,
          fetchFn: fakeFetch(() => new Error("offline")).fn,
        })
      ).status,
    ).toBe("error");
    // The file is this device's name, but the content was sealed under another token.
    expect(
      (
        await fetchGistAddress({
          gistId: GIST,
          token: OTHER,
          fetchFn: fakeFetch(() => response(200, gistWith(addressFileFor(OTHER), UP.sealedBase64)))
            .fn,
        })
      ).status,
    ).toBe("error");
  });

  it("sends the gist ID and nothing secret: not the token, and no authorization header", async () => {
    const { fn, calls } = fakeFetch(() => response(304));
    await fetchGistAddress({ gistId: GIST, token: UP.token, etag: '"v1"', fetchFn: fn });
    expect(calls[0]!.url).not.toContain(UP.token);
    expect(JSON.stringify(calls[0]!.init)).not.toContain(UP.token);
    expect(calls[0]!.init.headers?.Authorization).toBeUndefined();
  });

  it("asks GitHub nothing when the gist ID is not hex, so the URL cannot be pointed elsewhere", async () => {
    const { fn, calls } = fakeFetch(() => response(200, {}));
    expect((await fetchGistAddress({ gistId: "../x", token: UP.token, fetchFn: fn })).status).toBe(
      "error",
    );
    expect(calls).toHaveLength(0);
  });

  it("uses the withdrawn vector as a withdrawal, with no rung to try", async () => {
    const { fn } = fakeFetch(() =>
      response(200, gistWith(WITHDRAWN.fileName, WITHDRAWN.sealedBase64)),
    );
    const result = await fetchGistAddress({ gistId: GIST, token: WITHDRAWN.token, fetchFn: fn });
    expect(result.status).toBe("ok");
    expect(result.address).toEqual({ url: null, ts: 1_790_000_600_000 });
    expect(addressRung(result.address)).toBeNull();
  });
});

describe("etagForBuild", () => {
  it("sends the stored ETag when the build has not changed", () => {
    expect(etagForBuild("218", "218", 'W/"abc"')).toBe('W/"abc"');
  });

  it("drops the stored ETag after a new build, so the first gist read is a full read", () => {
    expect(etagForBuild("217", "218", 'W/"abc"')).toBeNull();
  });

  it("drops the ETag when no build was recorded yet (the first run after this change)", () => {
    expect(etagForBuild(null, "218", 'W/"abc"')).toBeNull();
  });

  it("returns null when there is no stored ETag", () => {
    expect(etagForBuild("218", "218", "")).toBeNull();
    expect(etagForBuild("218", "218", null)).toBeNull();
  });
});
