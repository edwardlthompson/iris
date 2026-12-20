import { describe, expect, it } from "vitest";
import { hostUsage, wantsHelp } from "./cli-args.js";

describe("host CLI arguments", () => {
  it("asks for help with --help or -h, wherever they sit in the arguments", () => {
    expect(wantsHelp(["--help"])).toBe(true);
    expect(wantsHelp(["-h"])).toBe(true);
    expect(wantsHelp(["--verbose", "--help"])).toBe(true);
  });

  it("does not treat no arguments, or other arguments, as a request for help", () => {
    expect(wantsHelp([])).toBe(false);
    expect(wantsHelp(["--unknown"])).toBe(false);
  });

  it("the usage text names the command and says that --help does not start the host", () => {
    const text = hostUsage();
    expect(text).toContain("iris-host");
    expect(text).toContain("--help");
    expect(text).toContain("--help does not start the host");
  });
});
