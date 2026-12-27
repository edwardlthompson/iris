import { describe, expect, it } from "vitest";
import { IRIS_TRAILER, hasIrisTrailer, withIrisTrailer } from "./commit-trailer.js";

describe("the Iris co-author trailer on commits Iris makes", () => {
  it("is the Co-Authored-By line for Iris", () => {
    expect(IRIS_TRAILER).toBe("Co-Authored-By: Iris <noreply@iris.local>");
  });

  it("adds the line after a blank line, under the message", () => {
    expect(withIrisTrailer("feat: add a thing")).toBe(
      "feat: add a thing\n\nCo-Authored-By: Iris <noreply@iris.local>",
    );
  });

  it("is written once, however many times it is applied", () => {
    const once = withIrisTrailer("fix: correct the total");
    expect(withIrisTrailer(once)).toBe(once);
    expect(withIrisTrailer(withIrisTrailer(once))).toBe(once);
  });

  it("joins an existing trailer block without a blank line, as git expects", () => {
    expect(withIrisTrailer("feat: x\n\nSigned-off-by: A <a@example.com>")).toBe(
      "feat: x\n\nSigned-off-by: A <a@example.com>\nCo-Authored-By: Iris <noreply@iris.local>",
    );
  });

  it("trims trailing whitespace before it adds the line", () => {
    expect(withIrisTrailer("feat: x \n\n")).toBe(
      "feat: x\n\nCo-Authored-By: Iris <noreply@iris.local>",
    );
  });

  it("detects the line whatever its case and line ending", () => {
    expect(hasIrisTrailer("feat: x\r\n\r\nco-authored-by: iris <noreply@iris.local>")).toBe(true);
    expect(hasIrisTrailer("feat: x")).toBe(false);
  });
});
