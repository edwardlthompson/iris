import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditFinding } from "../security-scan.js";
import {
  addScanSchedule,
  checkScanInput,
  loadScanSchedules,
  removeScanSchedule,
  scanIsDue,
  SCAN_SCHEDULE_CAP,
  tickSecurityScans,
  type ScanRun,
  type ScanSchedule,
} from "./security-scan-schedule.js";

const HOUR = 3_600_000;
let dir: string;
let file: string;
let repo: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-scan-sched-"));
  file = join(dir, "security-scan-schedules.json");
  repo = join(dir, "repo");
  // The root must be an existing folder, so make one.
  mkdirSync(repo);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const finding = (name: string, severity: AuditFinding["severity"]): AuditFinding => ({
  name,
  severity,
  title: `${name} advisory`,
  url: `https://example.test/${name}`,
  range: ">=1.0.0",
  fixed: false,
});

function schedule(overrides: Partial<ScanSchedule> = {}): ScanSchedule {
  return { id: "ss1", root: repo, pr: 7, everyHours: 24, createdAt: 0, ...overrides };
}

describe("checkScanInput", () => {
  it("needs an absolute folder that exists, a PR in range, and a whole-hour interval", () => {
    expect(checkScanInput({ root: repo, pr: 7, everyHours: 24 })).toBeNull();
    expect(checkScanInput({ root: "relative/path", pr: 7, everyHours: 24 })).toMatch(/absolute/);
    expect(checkScanInput({ root: join(dir, "missing"), pr: 7, everyHours: 24 })).toMatch(
      /absolute/,
    );
    expect(checkScanInput({ root: repo, pr: 0, everyHours: 24 })).toMatch(/PR number/);
    expect(checkScanInput({ root: repo, pr: 1.5, everyHours: 24 })).toMatch(/PR number/);
    expect(checkScanInput({ root: repo, pr: 7, everyHours: 0 })).toMatch(/interval/);
    expect(checkScanInput({ root: repo, pr: 7, everyHours: 169 })).toMatch(/interval/);
    expect(checkScanInput({ root: repo, pr: 7, everyHours: 2.5 })).toMatch(/interval/);
  });
});

describe("addScanSchedule and removeScanSchedule", () => {
  it("saves a schedule and returns it", () => {
    const res = addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 1000, () => "ss-a");
    expect(res).toEqual({
      ok: true,
      schedule: expect.objectContaining({ id: "ss-a", pr: 7, everyHours: 24 }),
    });
    expect(loadScanSchedules(file)).toHaveLength(1);
  });

  it("refuses the sixth schedule and leaves the list as it was", () => {
    for (let i = 0; i < SCAN_SCHEDULE_CAP; i++) {
      expect(
        addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 1000, () => `ss-${i}`).ok,
      ).toBe(true);
    }
    const res = addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 1000, () => "extra");
    expect(res).toEqual({ ok: false, error: expect.stringMatching(/At most 5/) });
    expect(loadScanSchedules(file)).toHaveLength(SCAN_SCHEDULE_CAP);
  });

  it("does not overwrite a corrupt file", () => {
    writeFileSync(file, "{ not json", "utf8");
    const res = addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 1000, () => "ss-x");
    expect(res.ok).toBe(false);
    expect(readFileSync(file, "utf8")).toBe("{ not json");
  });

  it("removes by id, and says so when the id is unknown", () => {
    addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 1000, () => "ss-r");
    expect(removeScanSchedule(file, "nope")).toBe(false);
    expect(removeScanSchedule(file, "ss-r")).toBe(true);
    expect(loadScanSchedules(file)).toHaveLength(0);
  });
});

describe("scanIsDue", () => {
  it("is due when it has never run, then again once its interval has passed", () => {
    expect(scanIsDue(schedule(), 0)).toBe(true);
    expect(scanIsDue(schedule({ lastRunAt: 0 }), 23 * HOUR)).toBe(false);
    expect(scanIsDue(schedule({ lastRunAt: 0 }), 24 * HOUR)).toBe(true);
  });
});

describe("tickSecurityScans (FU-04)", () => {
  it("runs a due scan once, and proposes the comment when it finds something", async () => {
    addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 0, () => "ss1");
    const run = vi.fn(async (): Promise<ScanRun> => ({
      ok: true,
      findings: [finding("lodash", "high")],
    }));
    const onProposal = vi.fn();
    await tickSecurityScans(file, 5 * HOUR, { run, onProposal });
    expect(run).toHaveBeenCalledTimes(1);
    expect(onProposal).toHaveBeenCalledTimes(1);
    const proposal = onProposal.mock.calls[0]?.[0];
    expect(proposal).toMatchObject({ id: "ss1", pr: 7, total: 1 });
    expect(proposal.text).toContain("lodash");
    expect(loadScanSchedules(file)[0]).toMatchObject({ lastRunAt: 5 * HOUR, lastTotal: 1 });
  });

  it("does not run a scan that is not yet due", async () => {
    addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 0, () => "ss1");
    await tickSecurityScans(file, 0, {
      run: async () => ({ ok: true, findings: [] }),
      onProposal: () => {},
    });
    const run = vi.fn(async (): Promise<ScanRun> => ({
      ok: true,
      findings: [finding("x", "low")],
    }));
    const onProposal = vi.fn();
    await tickSecurityScans(file, 10 * HOUR, { run, onProposal });
    expect(run).not.toHaveBeenCalled();
    expect(onProposal).not.toHaveBeenCalled();
  });

  it("proposes nothing for a clean run, and keeps the zero count", async () => {
    addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 0, () => "ss1");
    const onProposal = vi.fn();
    await tickSecurityScans(file, HOUR, {
      run: async () => ({ ok: true, findings: [] }),
      onProposal,
    });
    expect(onProposal).not.toHaveBeenCalled();
    const saved = loadScanSchedules(file)[0];
    expect(saved).toMatchObject({ lastTotal: 0 });
    expect(saved?.lastError).toBeUndefined();
  });

  it("records a failed run as the last error, counts it as run, and proposes nothing", async () => {
    addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 0, () => "ss1");
    const onProposal = vi.fn();
    await tickSecurityScans(file, HOUR, {
      run: async () => ({ ok: false, error: "pnpm not found" }),
      onProposal,
    });
    expect(onProposal).not.toHaveBeenCalled();
    expect(loadScanSchedules(file)[0]).toMatchObject({
      lastRunAt: HOUR,
      lastError: "pnpm not found",
    });
    // The failed run counts as run, so the next pass does not retry it straight away.
    const run = vi.fn(async (): Promise<ScanRun> => ({ ok: true, findings: [] }));
    await tickSecurityScans(file, HOUR + 60_000, { run, onProposal });
    expect(run).not.toHaveBeenCalled();
  });

  it("never posts: the pass takes no GitHub client and only reports", async () => {
    addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 0, () => "ss1");
    const before = readFileSync(file, "utf8");
    await tickSecurityScans(file, HOUR, {
      run: async () => ({ ok: true, findings: [finding("a", "critical")] }),
      onProposal: () => {},
    });
    // The file changes only for the run's own fields; nothing about posting is stored.
    const after = readFileSync(file, "utf8");
    expect(after).not.toBe(before);
    expect(after).not.toMatch(/posted|comment_url/);
  });

  it("does nothing when the schedule file is corrupt, and leaves it unchanged", async () => {
    writeFileSync(file, "[ broken", "utf8");
    const run = vi.fn(async (): Promise<ScanRun> => ({ ok: true, findings: [] }));
    await expect(
      tickSecurityScans(file, HOUR, { run, onProposal: () => {} }),
    ).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
    expect(readFileSync(file, "utf8")).toBe("[ broken");
  });

  it("keeps a schedule that was added during the scan", async () => {
    addScanSchedule(file, { root: repo, pr: 7, everyHours: 24 }, 0, () => "ss1");
    await tickSecurityScans(file, HOUR, {
      run: async () => {
        addScanSchedule(file, { root: repo, pr: 9, everyHours: 24 }, 0, () => "ss2");
        return { ok: true, findings: [] };
      },
      onProposal: () => {},
    });
    const ids = loadScanSchedules(file).map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["ss1", "ss2"]));
  });
});
