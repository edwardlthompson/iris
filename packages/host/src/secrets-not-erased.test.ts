import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listBotSecretOrigins, saveBotSecret } from "./browser/secrets.js";
import { deleteEncryptedLegKey, loadEncryptedLegKeys, saveEncryptedLegKey } from "./os-keychain.js";

// Rule R-18 (docs/IRIS_RULES.md): a store of secrets is never written over while it cannot be read, and a master key
// file is never replaced while it exists. Either one would erase every saved key or login at once. The values here are
// placeholders, and the native keychain is off under test, so the fallback encryption is used.

const savedHome = process.env.IRIS_HOME;
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-secrets-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("the leg-key store is not written over while unreadable (R-18)", () => {
  it("saving a key over an unreadable store throws, and the store's bytes are unchanged", () => {
    const file = join(home, "leg-keys.enc.json");
    writeFileSync(file, "{not json");

    expect(() => saveEncryptedLegKey("VENICE_API_KEY", "test-venice-placeholder")).toThrow(
      /cannot be read.*nothing was written/,
    );
    expect(readFileSync(file, "utf8")).toBe("{not json");
  });

  it("deleting a key from an unreadable store throws, and the store's bytes are unchanged", () => {
    const file = join(home, "leg-keys.enc.json");
    writeFileSync(file, "{not json");

    expect(() => deleteEncryptedLegKey("VENICE_API_KEY")).toThrow(/cannot be read/);
    expect(readFileSync(file, "utf8")).toBe("{not json");
  });

  it("reading an unreadable store logs the problem, returns nothing, and leaves the file in place", () => {
    const file = join(home, "leg-keys.enc.json");
    writeFileSync(file, "{not json");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(loadEncryptedLegKeys()).toEqual({});
      expect(log.mock.calls.flat().join(" ")).toMatch(/leg keys could not be read/);
      expect(readFileSync(file, "utf8")).toBe("{not json");
    } finally {
      log.mockRestore();
    }
  });

  it("saving a second key keeps the first one", () => {
    saveEncryptedLegKey("VENICE_API_KEY", "test-venice-placeholder");
    saveEncryptedLegKey("OPENAI_API_KEY", "test-openai-placeholder");

    expect(loadEncryptedLegKeys()).toEqual({
      VENICE_API_KEY: "test-venice-placeholder",
      OPENAI_API_KEY: "test-openai-placeholder",
    });
  });
});

describe("the bot login store and its key are not written over (R-18)", () => {
  it("saving a login for a bot whose store cannot be read throws, and the store is unchanged", () => {
    const dir = join(home, "bot-secrets");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "bot-one.enc"), "damaged");

    expect(() =>
      saveBotSecret("bot-one", "https://example.test", { username: "u", password: "placeholder" }),
    ).toThrow(/cannot be read.*nothing was written/);
    expect(readFileSync(join(dir, "bot-one.enc"), "utf8")).toBe("damaged");
  });

  it("an existing master key file is not replaced when it cannot be used", () => {
    const dir = join(home, "bot-secrets");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, ".key"), "not-a-usable-key");

    expect(() =>
      saveBotSecret("bot-two", "https://example.test", { username: "u", password: "placeholder" }),
    ).toThrow(/key for saved bot logins/);
    expect(readFileSync(join(dir, ".key"), "utf8")).toBe("not-a-usable-key");
  });

  it("a login saved for a bot can be read back, by origin and field name only", () => {
    saveBotSecret("bot-three", "https://example.test", { username: "u", password: "placeholder" });

    expect(listBotSecretOrigins("bot-three")).toEqual([
      { origin: "https://example.test", fields: ["username", "password"] },
    ]);
  });
});
