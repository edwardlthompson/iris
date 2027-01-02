import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Pictures are sealed to this phone (media-seal.js). These checks keep the phone from ever writing one out, fetching
// one before the user taps it, or sending its private key anywhere.
const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (name: string) => readFileSync(join(www, name), "utf8");
const tab = read("images-tab.js");
const boot = read("boot.js");
const sw = read("sw.js");
const css = read("css/images-tab.css");
const version = read("app-version.js");

describe("the Images tab opens a sealed picture only when the user taps it", () => {
  it("opens the host's sealed reply with this phone's key, and no longer takes plain picture data", () => {
    expect(tab).toMatch(/msg\.type === "image_sealed"/);
    expect(tab).toMatch(/openMediaEnvelope\(msg\.envelope, mediaKeys\)/);
    expect(tab).not.toMatch(/msg\.type === "image_data"/);
  });

  it("fetches nothing on its own: no loop over the list or the done replies asks for every picture", () => {
    expect(tab).not.toMatch(
      /for \(const r of (receipts|msg\.receipts)\) send\(\{ type: "image_get"/,
    );
    expect(tab).not.toMatch(/Request all images that aren't loaded/);
  });

  it("has no Save, Download, or save-to-device path for a picture", () => {
    expect(tab).not.toMatch(/saveGalleryImage\(/);
    expect(tab).not.toMatch(/saveReceiptImage/);
    expect(tab).not.toMatch(/imgGalleryDownload/);
    expect(tab).not.toMatch(/pendingSaveId/);
    expect(tab).not.toMatch(/document_save_desktop/);
  });

  it("shows an unopened picture as a blurred 'Tap to reveal' card, and reveals it on tap", () => {
    expect(tab).toMatch(/imgThumb imgSealed/);
    expect(tab).toMatch(/"Tap to reveal"/);
    expect(tab).toMatch(/if \(btn\.dataset\.load\) \{[\s\S]*?revealPicture\(r\.id\)/);
    expect(css).toMatch(/\.imgThumb\.imgSealed\s*\{[\s\S]*?backdrop-filter: blur\(18px\)/);
  });

  it("opens a picture before any action that needs its prompt or its bytes", () => {
    expect(tab).toMatch(/const PICTURE_ACTIONS = new Set\(\[[^\]]*"vary"[^\]]*"upscale"/);
    expect(tab).toMatch(/if \(PICTURE_ACTIONS\.has\(action\)\)/);
    expect(tab).toMatch(/inputData: revealed\.get\(r\.id\)\?\.base64/);
    expect(tab).toMatch(/inputData: picture\.base64/);
    expect(tab).toMatch(
      /\.\.\.\(reference\?\.base64 \? \{ inputData: reference\.base64 \} : \{\}\)/,
    );
  });

  it("releases a deleted picture's address, and opens the other picture before a compare", () => {
    expect(tab).toMatch(/image_deleted"\) \{[\s\S]{0,200}revealed\.delete\(msg\.id\)/);
    expect(tab).toMatch(/action === "compare"[\s\S]{0,400}revealPicture\(prev\.id\)/);
  });

  it("sends a recipe's inpaint masks from this phone, opened first", () => {
    expect(tab).toMatch(/s\.op === "inpaint" && s\.maskImageId/);
    expect(tab).toMatch(/\.\.\.\(maskIds\.length \? \{ masks \} : \{\}\)/);
  });
});

describe("the phone's key for sealed pictures", () => {
  it("sends only the public half, at pairing, after the host has the session", () => {
    expect(boot).toMatch(/import \{ loadMediaKey, mediaKeyPublicB64 \} from "\.\/media-seal\.js"/);
    expect(boot).toMatch(
      /msg\.type === "paired"[\s\S]{0,200}type: "media_key", publicKey: mediaKeyPublicB64\(loadMediaKey\(\)\)/,
    );
    expect(boot).not.toMatch(/privateKey/);
  });
});

describe("the shell ships the new modules, and its cache and version move together", () => {
  it("precaches the sealing module and the vendored X25519 and ChaCha20-Poly1305 code", () => {
    expect(sw).toContain('"./media-seal.js"');
    expect(sw).toContain('"./vendor/noble-curves-1.9.7/esm/ed25519.js"');
    expect(sw).toContain('"./vendor/noble-curves-1.9.7/esm/abstract/montgomery.js"');
    expect(sw).toContain('"./vendor/noble-ciphers-1.3.0/chacha.js"');
  });

  it("keeps the shell cache and the UI version in step, at 405 or later", () => {
    const ui = /export const UI_VERSION = (\d+);/.exec(version);
    expect(ui).not.toBeNull();
    const uiVersion = Number(ui?.[1]);
    expect(uiVersion).toBeGreaterThanOrEqual(405);
    expect(sw).toContain(`const CACHE = "iris-shell-v${uiVersion}";`);
  });
});
