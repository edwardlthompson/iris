import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPairCodeFile } from "./pair-code-file.js";

describe("pair-code.json, read by the PC's auto-pair", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-pair-code-file-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const read = () =>
    JSON.parse(readFileSync(join(dir, "pair-code.json"), "utf8")) as {
      code: string;
      ws: string;
      rungs: unknown[];
      ts: number;
    };

  it("writes the code, the first rung's address and every rung", async () => {
    const rungs = [
      { rung: "lan", ws: "ws://10.0.0.7:7842" },
      { rung: "loopback", ws: "ws://127.0.0.1:7842" },
    ] as const;
    const file = createPairCodeFile({ dir, port: 7842, rungs: () => [...rungs] });
    file.publish("482913");
    await file.flush();

    const body = read();
    expect(body.code).toBe("482913");
    expect(body.ws).toBe("ws://10.0.0.7:7842");
    expect(body.rungs).toEqual([...rungs]);
    expect(typeof body.ts).toBe("number");
  });

  it("falls back to this machine's loopback address when no rung is listed", async () => {
    const file = createPairCodeFile({ dir, port: 9000, rungs: () => [] });
    file.publish("000111");
    await file.flush();

    expect(read().ws).toBe("ws://127.0.0.1:9000");
  });

  it("ends on the latest code when several are published one after another", async () => {
    const file = createPairCodeFile({ dir, port: 7842, rungs: () => [] });
    for (const code of ["111111", "222222", "333333"]) file.publish(code);
    await file.flush();

    expect(read().code).toBe("333333");
  });
});
