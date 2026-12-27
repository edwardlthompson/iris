import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LLAMACPP_INSTALL_HINT,
  createLlamacppSupervisor,
  locateLlamaServerBinary,
} from "./llamacpp-server.js";

const dirs: string[] = [];
function tempHome(): string {
  const d = mkdtempSync(join(tmpdir(), "iris-llamacpp-srv-"));
  dirs.push(d);
  return d;
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("llamacpp-server supervisor (S92-02 / brief S91-02)", () => {
  it("disables the leg cleanly when no llama-server binary is found", async () => {
    const sup = createLlamacppSupervisor({ exists: () => false, irisHome: tempHome() });
    const res = await sup.start({ port: 8080, pathEnv: "", localAppData: "" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.state).toBe("no_binary");
      expect(res.hint).toBe(LLAMACPP_INSTALL_HINT);
    }
    expect(
      locateLlamaServerBinary({
        prefPath: "C:/custom/llama-server.exe",
        exists: (f) => f === "C:/custom/llama-server.exe",
      }),
    ).toBe("C:/custom/llama-server.exe");
  });

  it("spawns on health 200, reuses the running server on second start, and releases port on stop", async () => {
    const spawnFn = vi.fn(() => ({ pid: 4242 }));
    const killTree = vi.fn(async () => {});
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/health")) return new Response("ok", { status: 200 });
      if (url.endsWith("/v1/models")) {
        return new Response(JSON.stringify({ data: [{ id: "muse-glimmer-1.5-30b" }] }), {
          status: 200,
        });
      }
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;

    const sup = createLlamacppSupervisor({
      exists: (f) => f.endsWith("llama-server"),
      spawnFn,
      fetchFn,
      killTree,
      irisHome: tempHome(),
    });
    const first = await sup.start({ port: 8081, modelName: "muse-glimmer-1.5-30b", pollMs: 1 });
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.reused).toBe(false);
    expect(spawnFn).toHaveBeenCalledTimes(1);

    const second = await sup.start({ port: 8081, modelName: "muse-glimmer-1.5-30b", pollMs: 1 });
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.reused).toBe(true);
    expect(spawnFn).toHaveBeenCalledTimes(1);

    expect(await sup.stop(8081)).toBe(true);
    expect(killTree).toHaveBeenCalledWith(4242);
    expect(sup.getInstance(8081)).toBeNull();
    expect(await sup.stop(8081)).toBe(false);
  });

  it("fails with the last 40 log lines if /health never reaches 200 before timeout", async () => {
    const home = tempHome();
    let tick = 0;
    const spawnFn = vi.fn((_bin: string, _args: string[], logPath: string) => {
      const dir = join(logPath, "..");
      mkdirSync(dir, { recursive: true });
      const lines = Array.from({ length: 50 }, (_, i) => `log line ${i + 1}`).join("\n");
      writeFileSync(logPath, lines, "utf8");
      return { pid: 999 };
    });
    const killTree = vi.fn(async () => {});
    const sup = createLlamacppSupervisor({
      exists: () => true,
      spawnFn,
      killTree,
      fetchFn: (async () => new Response("loading", { status: 503 })) as unknown as typeof fetch,
      now: () => tick,
      sleep: async (ms) => {
        tick += ms;
      },
      irisHome: home,
    });
    const res = await sup.start({ port: 8082, timeoutMs: 20, pollMs: 10 });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.state).toBe("failed");
      expect(res.logTail).toHaveLength(40);
      expect(res.logTail?.[0]).toBe("log line 11");
      expect(res.logTail?.[39]).toBe("log line 50");
    }
    expect(killTree).toHaveBeenCalledWith(999);
  });
});
