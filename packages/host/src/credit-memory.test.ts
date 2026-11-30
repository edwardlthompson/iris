import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CREDIT_HOLD_MS,
  clearCreditHolds,
  configureHoldFile,
  creditHoldNotes,
  creditHolds,
  forgetHoldsInMemory,
  holdForCredits,
  holdUntil,
} from "./credit-memory.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

afterEach(() => clearCreditHolds());

describe("held models survive a restart", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-holds-"));
  });
  afterEach(() => {
    configureHoldFile(null);
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps a hold on disk and brings it back after a restart, with its note", () => {
    const file = join(dir, "quota-holds.json");
    configureHoldFile(file, 0);
    holdUntil("ag:claude", 5 * DAY, "Antigravity · Claude/GPT is out of quota until Dec 5.");
    forgetHoldsInMemory();
    configureHoldFile(file, MINUTE);
    expect(creditHolds(MINUTE)).toEqual({ "ag:claude": Math.ceil((5 * DAY - MINUTE) / MINUTE) });
    expect(creditHoldNotes(MINUTE)).toEqual({
      "ag:claude": "Antigravity · Claude/GPT is out of quota until Dec 5.",
    });
  });

  it("drops a hold whose time passed while the host was down", () => {
    const file = join(dir, "quota-holds.json");
    configureHoldFile(file, 0);
    holdUntil("claude:fable-5.2", MINUTE);
    forgetHoldsInMemory();
    configureHoldFile(file, 2 * MINUTE);
    expect(creditHolds(2 * MINUTE)).toEqual({});
  });

  it("writes nothing to disk when no file is configured", () => {
    holdUntil("claude:opus-5.5", 5 * MINUTE);
    expect(creditHolds(0)).toEqual({ "claude:opus-5.5": 5 });
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("credit holds", () => {
  it("holds a model that refused for credits, and says how many minutes are left", () => {
    holdForCredits("claude:fable-5.2", 0);
    expect(creditHolds(MINUTE)).toEqual({ "claude:fable-5.2": 14 });
  });

  it("releases the hold after 15 minutes, so the model is tried again", () => {
    holdForCredits("claude:fable-5.2", 0);
    expect(creditHolds(CREDIT_HOLD_MS - 1)).toEqual({ "claude:fable-5.2": 1 });
    expect(creditHolds(CREDIT_HOLD_MS)).toEqual({});
  });

  it("starts the 15 minutes again when the model refuses again", () => {
    holdForCredits("claude:fable-5.2", 0);
    holdForCredits("claude:fable-5.2", 10 * MINUTE);
    expect(creditHolds(20 * MINUTE)).toEqual({ "claude:fable-5.2": 5 });
  });

  it("holds each model on its own clock", () => {
    holdForCredits("claude:fable-5.2", 0);
    holdForCredits("claude:opus-5.5", 5 * MINUTE);
    expect(creditHolds(6 * MINUTE)).toEqual({ "claude:fable-5.2": 9, "claude:opus-5.5": 14 });
  });

  it("holds nothing when no model has refused", () => {
    expect(creditHolds(0)).toEqual({});
  });
});
