import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addMediaRecipient, listMediaRecipients } from "./media-recipients.js";
import { mediaKeyId } from "./media-seal.js";

function publicKeyB64(): string {
  const { publicKey } = generateKeyPairSync("x25519");
  return Buffer.from(
    (publicKey.export({ format: "jwk" }) as { x: string }).x,
    "base64url",
  ).toString("base64");
}

async function file(): Promise<string> {
  return path.join(await mkdtemp(path.join(tmpdir(), "iris-rcpt-")), "media-recipients.json");
}

describe("media recipients (the device keys the host seals pictures to)", () => {
  it("keeps a paired phone's public key once, under its key id", async () => {
    const f = await file();
    const key = publicKeyB64();
    expect(await addMediaRecipient(key, f)).toEqual({
      kid: mediaKeyId(Buffer.from(key, "base64")),
      added: true,
    });
    expect(await addMediaRecipient(key, f)).toMatchObject({ added: false });
    expect(await listMediaRecipients(f)).toEqual([
      { kid: mediaKeyId(Buffer.from(key, "base64")), publicKey: key },
    ]);
  });

  it("keeps every device, so a picture is sealed to the phone and the desktop alike", async () => {
    const f = await file();
    await addMediaRecipient(publicKeyB64(), f);
    await addMediaRecipient(publicKeyB64(), f);
    expect((await listMediaRecipients(f)).length).toBe(2);
  });

  it("refuses a key that is not 32 bytes, or that is not canonical base64", async () => {
    const f = await file();
    await expect(addMediaRecipient(Buffer.alloc(31).toString("base64"), f)).rejects.toThrow(
      /32-byte/,
    );
    await expect(addMediaRecipient("not base64 !!", f)).rejects.toThrow(/32-byte/);
    expect(await listMediaRecipients(f)).toEqual([]);
  });

  it("stores only public material on disk", async () => {
    const f = await file();
    await addMediaRecipient(publicKeyB64(), f);
    const text = await readFile(f, "utf8");
    expect(text).toMatch(/"publicKey"/);
    expect(text).not.toMatch(/private|"d"/i);
  });
});
