import { afterEach, describe, expect, it, vi } from "vitest";
import { isTransientFsError, retryTransient } from "./fs-transient.js";

const fsError = (code: string, message = `${code}: something went wrong`): Error =>
  Object.assign(new Error(message), { code });

describe("which file errors are worth another try", () => {
  it("treats a busy file as transient on every platform", () => {
    for (const platform of ["win32", "linux", "darwin"] as const) {
      expect(isTransientFsError(fsError("EBUSY"), platform)).toBe(true);
    }
  });

  it("treats the errors a Windows scanner or build tool causes as transient only on Windows", () => {
    // A file that Defender, the indexer or a Gradle daemon has just touched answers UNKNOWN, EPERM or EACCES for a moment.
    for (const code of ["UNKNOWN", "EPERM", "EACCES"]) {
      expect(isTransientFsError(fsError(code), "win32")).toBe(true);
      expect(isTransientFsError(fsError(code), "linux")).toBe(false);
    }
  });

  it("never retries an error that will not clear", () => {
    for (const code of ["ENOENT", "EISDIR", "ENOTDIR", "ENOSPC", "EEXIST"]) {
      expect(isTransientFsError(fsError(code), "win32")).toBe(false);
    }
    expect(isTransientFsError("boom", "win32")).toBe(false);
    expect(isTransientFsError(undefined, "win32")).toBe(false);
    expect(isTransientFsError(new Error("no code"), "win32")).toBe(false);
  });
});

describe("retryTransient", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns the value of a first try that works, without waiting", async () => {
    const sleep = vi.fn(async () => undefined);
    const run = vi.fn(async () => "wrote it");
    await expect(retryTransient(run, { sleep, platform: "win32" })).resolves.toBe("wrote it");
    expect(run).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("tries again after a Windows lock and returns the later success", async () => {
    const waits: number[] = [];
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(
        fsError("UNKNOWN", "UNKNOWN: unknown error, open 'C:\\repo\\build.gradle.kts'"),
      )
      .mockResolvedValueOnce("wrote it");
    const out = await retryTransient(run, {
      platform: "win32",
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(out).toBe("wrote it");
    expect(run).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([60]);
  });

  it("waits a little longer before each further try", async () => {
    const waits: number[] = [];
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(fsError("EBUSY"))
      .mockRejectedValueOnce(fsError("EBUSY"))
      .mockRejectedValueOnce(fsError("EBUSY"))
      .mockResolvedValueOnce("ok");
    await retryTransient(run, {
      platform: "win32",
      tries: 4,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(waits).toEqual([60, 120, 240]);
  });

  it("gives up after the last try and throws the error it ended on", async () => {
    const last = fsError("EBUSY", "EBUSY: resource busy or locked, open 'x'");
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(fsError("EBUSY"))
      .mockRejectedValueOnce(fsError("EBUSY"))
      .mockRejectedValueOnce(last);
    await expect(
      retryTransient(run, { platform: "win32", tries: 3, sleep: async () => undefined }),
    ).rejects.toBe(last);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("does not retry an error that will not clear", async () => {
    const sleep = vi.fn(async () => undefined);
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(fsError("ENOENT"));
    await expect(retryTransient(run, { platform: "win32", sleep })).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("does not retry a permission error on a platform where it is permanent", async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(fsError("EACCES"));
    await expect(
      retryTransient(run, { platform: "linux", sleep: async () => undefined }),
    ).rejects.toMatchObject({ code: "EACCES" });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
