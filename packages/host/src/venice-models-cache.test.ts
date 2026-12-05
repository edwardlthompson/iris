import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  chooseVeniceModels,
  recallVeniceModels,
  rememberVeniceModels,
} from "./venice-models-cache.js";

describe("the saved Venice model list", () => {
  let home: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "iris-venice-"));
  });

  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  it("is empty before any live list was saved", () => {
    expect(recallVeniceModels(home)).toEqual([]);
  });

  it("recalls the last live list", () => {
    rememberVeniceModels(home, ["claude-sonnet-5-5", "openai-gpt-62-sol-pro"]);
    expect(recallVeniceModels(home)).toEqual(["claude-sonnet-5-5", "openai-gpt-62-sol-pro"]);
  });

  it("keeps the saved list when a later live list comes back empty", () => {
    rememberVeniceModels(home, ["claude-sonnet-5-5"]);
    rememberVeniceModels(home, []);
    expect(recallVeniceModels(home)).toEqual(["claude-sonnet-5-5"]);
  });

  it("reads a damaged file as empty", () => {
    writeFileSync(join(home, "venice-models.json"), "{not json", "utf8");
    expect(recallVeniceModels(home)).toEqual([]);
  });

  it("prefers the live list, then the saved one", () => {
    expect(chooseVeniceModels(["live-a"], ["saved-b"])).toEqual(["live-a"]);
    expect(chooseVeniceModels([], ["saved-b"])).toEqual(["saved-b"]);
    expect(chooseVeniceModels([], [])).toEqual([]);
  });
});
