import { describe, expect, it } from "vitest";
import {
  rememberInstallRefs,
  resolveInstallRef,
  resolveInstallSource,
} from "./local-install-refs.js";

describe("resolveInstallSource tells an install whether to pull or import", () => {
  it("an imported row resolves to its reference and the file it imports", () => {
    rememberInstallRefs([
      {
        id: "aa:muse",
        installRef: "hf.co/a/b:Q4_K",
        importFrom: { repo: "a/b", quant: "Q4_K", bytes: 10 },
      },
    ]);
    expect(resolveInstallSource("aa:muse")).toEqual({
      ref: "hf.co/a/b:Q4_K",
      importFrom: { repo: "a/b", quant: "Q4_K", bytes: 10 },
    });
    expect(resolveInstallRef("aa:muse")).toBe("hf.co/a/b:Q4_K");
  });

  it("a pulled row has no import source", () => {
    rememberInstallRefs([{ id: "aa:q", installRef: "hf.co/x/y:IQ4", importFrom: null }]);
    expect(resolveInstallSource("aa:q")).toEqual({ ref: "hf.co/x/y:IQ4", importFrom: null });
  });

  it("a catalog id passes through as a pull with no import source", () => {
    expect(resolveInstallSource("gemma4:26b-a4b")).toEqual({
      ref: "gemma4:26b-a4b",
      importFrom: null,
    });
  });

  it("an Artificial Analysis id that was not listed last resolves to nothing", () => {
    rememberInstallRefs([]);
    expect(resolveInstallSource("aa:never-listed")).toBeNull();
  });
});
