import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { killTree } from "@iris/adapter-acp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createCliRunRegistry,
  planReap,
  reapStaleCliRuns,
  type CliRunRecord,
} from "./cli-run-registry.js";
import { listProcessLines, parseWindowsRows } from "./process-table.js";

const records: CliRunRecord[] = [
  { pid: 10, leg: "cursor", command: "C:\\Users\\me\\cursor-agent\\agent.cmd", startedAt: 1000 },
  { pid: 11, leg: "grok", command: "C:\\Users\\me\\.grok\\bin\\grok.exe", startedAt: 1000 },
  { pid: 12, leg: "antigravity", command: "C:\\agy\\agy.exe", startedAt: 1000 },
];

describe("planReap", () => {
  it("picks only runs whose process still runs the same program", () => {
    const processes = [
      { pid: 10, commandLine: 'cmd.exe /d /c "C:\\Users\\me\\cursor-agent\\agent.cmd" acp' },
      { pid: 11, commandLine: "node.exe C:\\somewhere\\index.js" },
    ];
    expect(planReap(records, processes)).toEqual([10]);
  });

  it("skips a process that started before the run did, since its pid was reused", () => {
    const reused = [{ pid: 10, commandLine: "agent.cmd acp", createdAt: -60_000 }];
    expect(planReap(records.slice(0, 1), reused)).toEqual([]);
    const ours = [{ pid: 10, commandLine: "agent.cmd acp", createdAt: 1500 }];
    expect(planReap(records.slice(0, 1), ours)).toEqual([10]);
  });
});

describe("the run file", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-runs-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("adds a run when it starts and forgets it when it ends", () => {
    const registry = createCliRunRegistry(join(dir, "cli-runs.json"));
    registry.add(records[0]!);
    registry.add(records[1]!);
    registry.remove(records[0]!.pid);
    expect(registry.list()).toEqual([records[1]]);
  });

  it("kills the leftover runs it finds, and clears the file", async () => {
    const file = join(dir, "cli-runs.json");
    createCliRunRegistry(file).add(records[0]!);
    const killed: number[] = [];
    const reaped = await reapStaleCliRuns({
      file,
      listProcesses: async () => [
        { pid: 10, commandLine: "agent.cmd acp", createdAt: 2000 },
        { pid: 99, commandLine: "agent.cmd acp", createdAt: 2000 },
      ],
      kill: (pid) => killed.push(pid),
    });
    expect(reaped).toEqual([10]);
    expect(killed).toEqual([10]);
    expect(createCliRunRegistry(file).list()).toEqual([]);
  });

  it("ends a leftover process of this computer, using the real process list", async () => {
    const file = join(dir, "cli-runs.json");
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], {
      stdio: "ignore",
    });
    const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    const pid = child.pid;
    expect(pid).toBeTypeOf("number");
    createCliRunRegistry(file).add({
      pid: pid!,
      leg: "grok",
      command: process.execPath,
      startedAt: Date.now(),
    });

    const reaped = await reapStaleCliRuns({
      file,
      listProcesses: listProcessLines,
      kill: (p) => killTree(p),
    });
    expect(reaped).toEqual([pid]);
    await exited;
  }, 60_000);
});

describe("parseWindowsRows", () => {
  it("reads one process or a list, and ignores empty output", () => {
    expect(parseWindowsRows("")).toEqual([]);
    expect(
      parseWindowsRows('{"ProcessId":7,"CommandLine":"agy.exe acp","CreatedAt":null}'),
    ).toEqual([{ pid: 7, commandLine: "agy.exe acp" }]);
    expect(
      parseWindowsRows(
        '[{"ProcessId":8,"CommandLine":"grok.exe agent stdio","CreatedAt":"2026-11-29T10:00:00.0000000Z"}]',
      ),
    ).toEqual([
      {
        pid: 8,
        commandLine: "grok.exe agent stdio",
        createdAt: Date.parse("2026-11-29T10:00:00Z"),
      },
    ]);
  });
});
