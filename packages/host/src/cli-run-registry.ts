import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import { readStateFile } from "./state-file.js";

const defaultRunsFile = (): string =>
  join(process.env.IRIS_HOME || join(homedir(), ".iris"), "cli-runs.json");

/** A command-line turn that is running, so a host that dies mid-run can end it when it starts again. */
export type CliRunRecord = { pid: number; leg: string; command: string; startedAt: number };

/** One process as the operating system lists it. `createdAt` is its start time in milliseconds, when known. */
export type ProcessLine = { pid: number; commandLine: string; createdAt?: number };

/**
 * The recorded runs whose process still runs the same program. The program name must appear in the
 * command line, and a process that started well before its run was recorded is someone else's (a reused pid).
 */
export function planReap(records: CliRunRecord[], processes: ProcessLine[]): number[] {
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  const picked: number[] = [];
  for (const rec of records) {
    const proc = byPid.get(rec.pid);
    if (!proc) continue;
    const program = (rec.command.split(/[\\/]/).pop() ?? "").toLowerCase();
    if (!program || !proc.commandLine.toLowerCase().includes(program)) continue;
    if (proc.createdAt !== undefined && proc.createdAt < rec.startedAt - 2_000) continue;
    picked.push(rec.pid);
  }
  return picked;
}

const RecordSchema = z.object({
  pid: z.number().int().positive(),
  leg: z.string(),
  command: z.string(),
  startedAt: z.number(),
});

function readRecords(file: string): CliRunRecord[] {
  // Rule R-02: a registry that cannot be read is kept aside before the next write could replace it.
  return readStateFile<CliRunRecord[]>(file, [], (text) => {
    const parsed = z.array(RecordSchema).safeParse(JSON.parse(text));
    if (!parsed.success) throw new Error("records do not match the registry shape");
    return parsed.data;
  });
}

function writeRecords(file: string, records: CliRunRecord[]): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(records, null, 2)}\n`, "utf8");
  } catch (err) {
    // The run is still ended by its own tree kill when the host stops cleanly, but a stop check that reads this file
    // would be wrong, so the failure goes to the host log.
    console.error(
      `[iris] could not write the CLI run registry: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/** The file of command-line runs in progress. A run is added when it starts and removed when it ends. */
export function createCliRunRegistry(file: string = defaultRunsFile()) {
  return {
    add(record: CliRunRecord): void {
      writeRecords(file, [...readRecords(file).filter((r) => r.pid !== record.pid), record]);
    },
    remove(pid: number): void {
      writeRecords(
        file,
        readRecords(file).filter((r) => r.pid !== pid),
      );
    },
    list(): CliRunRecord[] {
      return readRecords(file);
    },
  };
}

/**
 * Ends the runs a previous host left behind. Only processes that still run the recorded program are
 * killed. The file is cleared afterwards. Returns the pids that were ended.
 */
export async function reapStaleCliRuns(opts: {
  file?: string;
  listProcesses: (pids: number[]) => Promise<ProcessLine[]>;
  kill: (pid: number) => void;
}): Promise<number[]> {
  const file = opts.file ?? defaultRunsFile();
  const records = readRecords(file);
  if (records.length === 0) return [];
  const processes = await opts.listProcesses(records.map((r) => r.pid));
  const doomed = planReap(records, processes);
  for (const pid of doomed) opts.kill(pid);
  writeRecords(file, []);
  return doomed;
}
