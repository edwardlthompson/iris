import { describe, expect, it } from "vitest";
import { PRE_TOKEN_RETRY_LIMIT, canRetryPreToken, preTokenRetryNote } from "./pool-pretoken.js";

describe("first-token stall retries", () => {
  it("allows a few retries in a row, not just one", () => {
    expect(PRE_TOKEN_RETRY_LIMIT).toBeGreaterThanOrEqual(3);
    expect(canRetryPreToken(0)).toBe(true);
    expect(canRetryPreToken(1)).toBe(true);
    expect(canRetryPreToken(PRE_TOKEN_RETRY_LIMIT - 1)).toBe(true);
  });

  it("gives up once the limit of stalls in a row is used", () => {
    expect(canRetryPreToken(PRE_TOKEN_RETRY_LIMIT)).toBe(false);
    expect(canRetryPreToken(PRE_TOKEN_RETRY_LIMIT + 5)).toBe(false);
  });

  it("treats a negative count as none used", () => {
    expect(canRetryPreToken(-1)).toBe(true);
  });

  it("words the note with the model and the attempt", () => {
    expect(preTokenRetryNote("Venice · hy4", 1)).toBe(
      `Venice · hy4 stalled before first token; retrying (1 of ${PRE_TOKEN_RETRY_LIMIT}).`,
    );
    expect(preTokenRetryNote("m", 3)).toContain(`3 of ${PRE_TOKEN_RETRY_LIMIT}`);
  });
});
