import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isTemporaryCheckout, RESTART_HELPER_SCRIPT, scheduleHostRestart } from "./host-restart.js";

describe("scheduleHostRestart", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts the detached helper with the old pid, the CLI and the folder, then stops after the delay", () => {
    const unref = vi.fn();
    const spawnFn = vi.fn(() => ({ unref }));
    const stop = vi.fn();

    scheduleHostRestart({
      pid: 4242,
      cli: "C:/iris/dist/cli.js",
      cwd: "C:/iris",
      stop,
      spawn: spawnFn,
    });

    expect(spawnFn).toHaveBeenCalledTimes(1);
    const [command, args, options] = spawnFn.mock.calls[0] as unknown as [
      string,
      string[],
      Record<string, unknown>,
    ];
    expect(command).toBe(process.execPath);
    expect(args[0]).toBe("-e");
    expect(args[1]).toBe(RESTART_HELPER_SCRIPT);
    expect(args.slice(2)).toEqual(["4242", "C:/iris/dist/cli.js", "C:/iris"]);
    expect(options).toMatchObject({ detached: true, stdio: "ignore", windowsHide: true });
    expect(unref).toHaveBeenCalled();

    expect(stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe("restart helper script", () => {
  it("waits for the old process to exit, then starts the CLI again in the given folder", async () => {
    const dir = await mkdtemp(join(tmpdir(), "iris-restart-"));
    try {
      const marker = join(dir, "started.txt");
      const cli = join(dir, "fake-cli.cjs");
      await writeFile(
        cli,
        `require("node:fs").writeFileSync(${JSON.stringify(marker)}, process.cwd());`,
        "utf8",
      );
      // The "old host": alive for about 1.5 s, then exits.
      const old = spawn(process.execPath, ["-e", "setTimeout(() => {}, 1500)"], {
        stdio: "ignore",
      });
      const oldExited = new Promise((resolve) => old.once("exit", resolve));

      const helper = spawn(
        process.execPath,
        ["-e", RESTART_HELPER_SCRIPT, String(old.pid), cli, dir],
        { detached: true, stdio: "ignore", windowsHide: true },
      );
      helper.unref();

      await oldExited;
      let text = "";
      for (let i = 0; i < 60 && !text; i++) {
        await new Promise((r) => setTimeout(r, 250));
        text = await readFile(marker, "utf8").catch(() => "");
      }
      expect(text).toBe(dir);
    } finally {
      // The detached helper may still hold the folder as its working directory for a moment (EBUSY on Windows).
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }, 20_000);
});

describe("restart helper falls back to the recorded checkout", () => {
  it("starts the host from host-root.txt when the CLI it was given has been deleted", async () => {
    const dir = await mkdtemp(join(tmpdir(), "iris-restart-fallback-"));
    try {
      const home = join(dir, "home");
      const root = join(dir, "stable-checkout");
      const hostDist = join(root, "packages", "host", "dist");
      await mkdir(hostDist, { recursive: true });
      await mkdir(home, { recursive: true });
      const marker = join(dir, "started.txt");
      await writeFile(join(home, "host-root.txt"), root, "utf8");
      await writeFile(
        join(hostDist, "cli.js"),
        `require("node:fs").writeFileSync(${JSON.stringify(marker)}, process.cwd());`,
        "utf8",
      );
      // The CLI the old host was started from: a temporary folder that no longer exists.
      const goneCli = join(dir, "iris-rel", "gone", "src", "packages", "host", "dist", "cli.js");
      const old = spawn(process.execPath, ["-e", "setTimeout(() => {}, 1000)"], {
        stdio: "ignore",
      });
      const oldExited = new Promise((resolve) => old.once("exit", resolve));

      const helper = spawn(
        process.execPath,
        ["-e", RESTART_HELPER_SCRIPT, String(old.pid), goneCli, join(dir, "iris-rel", "gone")],
        {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
          env: { ...process.env, IRIS_HOME: home },
        },
      );
      helper.unref();

      await oldExited;
      let text = "";
      for (let i = 0; i < 60 && !text; i++) {
        await new Promise((r) => setTimeout(r, 250));
        text = await readFile(marker, "utf8").catch(() => "");
      }
      expect(text).toBe(root);
      const log = await readFile(join(home, "host-restart.log"), "utf8");
      expect(log).toContain("is gone; starting from");
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }, 20_000);
});

describe("isTemporaryCheckout", () => {
  it("flags release work folders and the OS temp folder, not a real checkout", () => {
    const tmp = "C:/Users/edwar/AppData/Local/Temp";
    const work = "C:/Users/edwar/iris-rel";
    expect(isTemporaryCheckout("C:/Users/edwar/iris-rel/0.9.7-dJTFfI/src", tmp, work)).toBe(true);
    expect(isTemporaryCheckout("C:\\Users\\edwar\\iris-rel\\0.9.7-dJTFfI\\src", tmp, work)).toBe(
      true,
    );
    expect(isTemporaryCheckout("C:/Users/edwar/AppData/Local/Temp/iris-x", tmp, work)).toBe(true);
    expect(isTemporaryCheckout("C:/Users/edwar/Iris", tmp, work)).toBe(false);
    // A folder that only shares a name prefix is a different folder.
    expect(isTemporaryCheckout("C:/Users/edwar/iris-release-notes", tmp, work)).toBe(false);
  });
});
