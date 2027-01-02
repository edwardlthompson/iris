import { describe, expect, it } from "vitest";
import {
  AUDIT_COMMENT_CAP,
  formatAuditComment,
  parsePnpmAudit,
  postAuditComment,
  runPnpmAudit,
  summarizeAudit,
  type AuditFinding,
} from "./security-scan.js";

const legacy = {
  advisories: {
    "1001": {
      module_name: "lodash",
      severity: "high",
      title: "Prototype Pollution",
      url: "https://github.com/advisories/GHSA-1",
      vulnerable_versions: "<4.17.21",
      patched_versions: ">=4.17.21",
    },
    "1002": {
      module_name: "minimist",
      severity: "critical",
      title: "Arg injection",
      url: "https://github.com/advisories/GHSA-2",
      vulnerable_versions: "<1.2.6",
      patched_versions: "<0.0.0",
    },
  },
};

const npmStyle = {
  vulnerabilities: {
    semver: {
      name: "semver",
      severity: "moderate",
      via: ["node-semver"],
      range: "<7.5.2",
      fixAvailable: true,
    },
    "node-semver": {
      name: "node-semver",
      severity: "moderate",
      via: [{ title: "ReDoS in semver", url: "https://github.com/advisories/GHSA-3" }],
      range: "<7.5.2",
      fixAvailable: false,
    },
    weird: { name: "weird", severity: "bogus", via: [], range: "*", fixAvailable: false },
  },
};

describe("parsePnpmAudit", () => {
  it("reads the older advisories shape, with the fix flag", () => {
    const found = parsePnpmAudit(legacy);
    expect(found).toEqual([
      {
        name: "lodash",
        severity: "high",
        title: "Prototype Pollution",
        url: "https://github.com/advisories/GHSA-1",
        range: "<4.17.21",
        fixed: true,
      },
      {
        name: "minimist",
        severity: "critical",
        title: "Arg injection",
        url: "https://github.com/advisories/GHSA-2",
        range: "<1.2.6",
        fixed: false,
      },
    ]);
  });

  it("reads the newer vulnerabilities shape, taking the title and link from the first advisory", () => {
    const found = parsePnpmAudit(npmStyle);
    expect(found.find((f) => f.name === "node-semver")).toMatchObject({
      severity: "moderate",
      title: "ReDoS in semver",
      url: "https://github.com/advisories/GHSA-3",
      fixed: false,
    });
    expect(found.find((f) => f.name === "semver")).toMatchObject({
      title: "",
      url: "",
      fixed: true,
    });
  });

  it("counts an unknown severity as info, so it is not dropped", () => {
    expect(parsePnpmAudit(npmStyle).find((f) => f.name === "weird")?.severity).toBe("info");
  });

  it("reads nothing from input that is not an audit", () => {
    expect(parsePnpmAudit(null)).toEqual([]);
    expect(parsePnpmAudit("text")).toEqual([]);
    expect(parsePnpmAudit({ other: 1 })).toEqual([]);
  });
});

describe("summarizeAudit", () => {
  it("counts by severity, orders the worst first, and caps the list", () => {
    const many: AuditFinding[] = Array.from({ length: 40 }, (_, i) => ({
      name: `pkg-${String(i).padStart(2, "0")}`,
      severity: i === 39 ? "critical" : "low",
      title: "t",
      url: "",
      range: "*",
      fixed: false,
    }));
    const s = summarizeAudit(many, 5);
    expect(s.total).toBe(40);
    expect(s.counts).toMatchObject({ critical: 1, low: 39, high: 0 });
    expect(s.shown).toHaveLength(5);
    expect(s.shown[0]?.name).toBe("pkg-39");
  });
});

describe("formatAuditComment", () => {
  it("says so when there is nothing to report", () => {
    expect(formatAuditComment([])).toContain("No known vulnerabilities");
  });

  it("lists the worst items and says nothing was changed", () => {
    const body = formatAuditComment(parsePnpmAudit(legacy));
    expect(body.startsWith("## Dependency audit")).toBe(true);
    // Worst first: the count line reads critical before high.
    expect(body).toContain("Found 2 issues: 1 critical, 1 high.");
    expect(body.indexOf("minimist")).toBeLessThan(body.indexOf("lodash"));
    expect(body).toContain("Nothing was changed.");
  });

  it("escapes markdown-breaking characters in titles and names", () => {
    const body = formatAuditComment([
      {
        name: "evil`pkg",
        severity: "high",
        title: "line one\nline two | pipe",
        url: "https://x.test",
        range: "*",
        fixed: false,
      },
    ]);
    expect(body).toContain("`evil pkg`");
    expect(body).toContain("line one line two   pipe");
  });

  it("notes when it shows only part of the list, and never passes the comment cap", () => {
    const many: AuditFinding[] = Array.from({ length: 200 }, (_, i) => ({
      name: `package-with-a-long-name-${i}`,
      severity: "moderate",
      title: "A long advisory title that takes some room in the comment",
      url: `https://github.com/advisories/GHSA-${i}`,
      range: "<9.9.9",
      fixed: true,
    }));
    const body = formatAuditComment(many);
    expect(body.length).toBeLessThanOrEqual(AUDIT_COMMENT_CAP);
    expect(body).toContain("Found 200 issues");
  });
});

describe("runPnpmAudit", () => {
  it("parses the runner's output and reads it when pnpm exits non-zero", async () => {
    const res = await runPnpmAudit("/repo", async () => JSON.stringify(legacy));
    expect(res).toEqual({ ok: true, findings: parsePnpmAudit(legacy) });
  });

  it("reports a failed run, such as no network, without throwing", async () => {
    const res = await runPnpmAudit("/repo", async () => {
      throw new Error("ENOTFOUND registry.npmjs.org");
    });
    expect(res).toEqual({ ok: false, error: "ENOTFOUND registry.npmjs.org" });
  });

  it("reports output that is not JSON as a failure", async () => {
    const res = await runPnpmAudit("/repo", async () => "not json");
    expect(res.ok).toBe(false);
  });
});

describe("postAuditComment", () => {
  it("posts one body as a single argument to one PR", async () => {
    const calls: string[][] = [];
    const res = await postAuditComment(42, "## Dependency audit", async (args) => {
      calls.push(args);
      return "https://github.com/o/r/pull/42#issuecomment-1\n";
    });
    expect(calls).toEqual([["pr", "comment", "42", "--body", "## Dependency audit"]]);
    expect(res).toEqual({ ok: true, url: "https://github.com/o/r/pull/42#issuecomment-1" });
  });

  it("refuses a bad PR number, an empty body, and a body over the cap, without calling gh", async () => {
    let called = false;
    const gh = async () => {
      called = true;
      return "";
    };
    expect(await postAuditComment(0, "x", gh)).toMatchObject({ ok: false });
    expect(await postAuditComment(1.5, "x", gh)).toMatchObject({ ok: false });
    expect(await postAuditComment(3, "", gh)).toMatchObject({ ok: false });
    expect(await postAuditComment(3, "x".repeat(AUDIT_COMMENT_CAP + 1), gh)).toMatchObject({
      ok: false,
    });
    expect(called).toBe(false);
  });

  it("reports a gh failure", async () => {
    const res = await postAuditComment(7, "body", async () => {
      throw new Error("gh: not logged in");
    });
    expect(res).toEqual({ ok: false, error: "gh: not logged in" });
  });
});
