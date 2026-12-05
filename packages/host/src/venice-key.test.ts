import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readVeniceKey } from "./venice-key.js";

describe("readVeniceKey", () => {
  let home: string;
  let savedEnv: string | undefined;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "venice-key-"));
    savedEnv = process.env.VENICE_API_KEY;
    delete process.env.VENICE_API_KEY;
  });

  afterEach(() => {
    if (savedEnv === undefined) delete process.env.VENICE_API_KEY;
    else process.env.VENICE_API_KEY = savedEnv;
    rmSync(home, { recursive: true, force: true });
  });

  it("reads the key from litellm.env, the file the LiteLLM proxy reads it from", () => {
    writeFileSync(
      join(home, "litellm.env"),
      "LITELLM_MASTER_KEY=sk-master\nVENICE_API_KEY=file-key\n",
    );
    expect(readVeniceKey(home)).toBe("file-key");
  });

  it("prefers the file over a key in the environment that may be stale", () => {
    process.env.VENICE_API_KEY = "env-key";
    writeFileSync(join(home, "litellm.env"), "VENICE_API_KEY=file-key\n");
    expect(readVeniceKey(home)).toBe("file-key");
  });

  it("accepts a quoted value", () => {
    writeFileSync(join(home, "litellm.env"), 'VENICE_API_KEY="quoted-key"\n');
    expect(readVeniceKey(home)).toBe("quoted-key");
  });

  it("falls back to the environment when the file has no Venice key", () => {
    process.env.VENICE_API_KEY = "  env-key  ";
    writeFileSync(join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-master\n");
    expect(readVeniceKey(home)).toBe("env-key");
  });

  it("falls back to the environment when there is no file", () => {
    process.env.VENICE_API_KEY = "env-key";
    expect(readVeniceKey(home)).toBe("env-key");
  });

  it("ignores a commented-out line", () => {
    writeFileSync(join(home, "litellm.env"), "# VENICE_API_KEY=old-key\n");
    expect(readVeniceKey(home)).toBe("");
  });

  it("is empty when neither the file nor the environment has a key", () => {
    expect(readVeniceKey(home)).toBe("");
  });
});
