import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import {
  appendTasksToBoard,
  approveSpecOnDisk,
  createSpecOnDisk,
  editSpecOnDisk,
  listSpecSlugs,
  loadSpec,
  parseSpecTasks,
  specFolder,
} from "./spec-gates-io.js";
import type { SpecTask } from "./spec-gates.js";

const LANE =
  "<!-- local-agent-lane:begin -->\n- 🔲 [AGENT][LOCAL] [P1] **EXISTING-1** old row\n<!-- local-agent-lane:end -->\n";

const task: SpecTask = {
  title: "Add the banner",
  scope: "packages/host/src/banner.ts",
  acceptance: ["banner shows", "banner hides"],
};

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "spec-gates-"));
  writeFileSync(join(root, "BUILD_PLAN.md"), `# BUILD_PLAN\n\n${LANE}`, "utf8");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function readBoard(): string {
  return readFileSync(join(root, "BUILD_PLAN.md"), "utf8");
}

describe("spec state on disk", () => {
  it("creates a spec once, and refuses a second spec with the same slug", () => {
    const made = createSpecOnDisk(root, { slug: "banner", title: "Banner" }, 10);
    expect(made.spec?.slug).toBe("banner");
    expect(existsSync(join(specFolder(root, "banner"), "spec.json"))).toBe(true);
    expect(createSpecOnDisk(root, { slug: "banner", title: "Again" }, 11).error).toMatch(
      /already exists/,
    );
  });

  it("refuses a slug that would leave docs/specs", () => {
    expect(() => specFolder(root, "../escape")).toThrow(/slug/);
    expect(createSpecOnDisk(root, { slug: "../escape", title: "x" }, 1).error).toMatch(/slug/);
  });

  it("returns null for a missing or corrupt state file, and lists only real specs", () => {
    expect(loadSpec(root, "nothing")).toBeNull();
    createSpecOnDisk(root, { slug: "zed", title: "Zed" }, 1);
    createSpecOnDisk(root, { slug: "alpha", title: "Alpha" }, 1);
    mkdirSync(join(root, "docs", "specs", "empty-folder"), { recursive: true });
    writeFileSync(join(root, "docs", "specs", "zed", "spec.json"), "{ not json", "utf8");
    expect(loadSpec(root, "zed")).toBeNull();
    // The listing checks that a state file exists, not that it parses, and a folder with no state file is skipped.
    expect(listSpecSlugs(root)).toEqual(["alpha", "zed"]);
  });
});

describe("approval flow", () => {
  function started(): void {
    createSpecOnDisk(root, { slug: "banner", title: "Banner" }, 10);
    editSpecOnDisk(
      root,
      "banner",
      { requirements: "Show a notice.", design: "One component.", tasks: [task] },
      11,
    );
  }

  it("writes each approved stage, and the tasks stage adds one board row per task", () => {
    started();
    const req = approveSpecOnDisk(root, "banner", "requirements", 12);
    expect(req.written?.[0]).toMatch(/requirements\.md$/);
    approveSpecOnDisk(root, "banner", "design", 13);
    const tasks = approveSpecOnDisk(root, "banner", "tasks", 14);
    expect(tasks.error).toBeUndefined();
    expect(tasks.board).toEqual({ added: 1, skipped: 0 });
    const board = readBoard();
    expect(board).toContain("**SPEC-banner-1** Add the banner.");
    // The new row sits inside the local lane, before its end marker.
    expect(board.indexOf("SPEC-banner-1")).toBeLessThan(
      board.indexOf("<!-- local-agent-lane:end -->"),
    );
    expect(board).toContain("**EXISTING-1**");
  });

  it("refuses the tasks stage before the design stage, and records nothing", () => {
    started();
    approveSpecOnDisk(root, "banner", "requirements", 12);
    const out = approveSpecOnDisk(root, "banner", "tasks", 13);
    expect(out.error).toBe("Approve design first, then tasks.");
    expect(loadSpec(root, "banner")?.approved).toEqual({ requirements: 12 });
    expect(readBoard()).not.toContain("SPEC-banner");
  });

  it("does not write board rows twice", () => {
    started();
    const board = join(root, "BUILD_PLAN.md");
    const spec = loadSpec(root, "banner");
    expect(spec).not.toBeNull();
    const first = appendTasksToBoard(board, spec!);
    const second = appendTasksToBoard(board, spec!);
    expect(first).toEqual({ added: 1, skipped: 0 });
    expect(second).toEqual({ added: 0, skipped: 1 });
    expect(readBoard().match(/SPEC-banner-1/g)).toHaveLength(1);
  });

  it("appends to the end of a board without a lane", () => {
    started();
    writeFileSync(join(root, "BUILD_PLAN.md"), "# BUILD_PLAN\n", "utf8");
    const spec = loadSpec(root, "banner")!;
    appendTasksToBoard(join(root, "BUILD_PLAN.md"), spec);
    expect(readBoard().trimEnd().endsWith("— scope: packages/host/src/banner.ts")).toBe(true);
  });

  it("keeps the approval unrecorded when the board cannot be written", () => {
    started();
    approveSpecOnDisk(root, "banner", "requirements", 12);
    approveSpecOnDisk(root, "banner", "design", 13);
    rmSync(join(root, "BUILD_PLAN.md"));
    const out = approveSpecOnDisk(root, "banner", "tasks", 14);
    expect(out.error).toMatch(/No BUILD_PLAN\.md/);
    expect(loadSpec(root, "banner")?.approved.tasks).toBeUndefined();
  });

  it("an edit that changes an approved stage removes its rendered file", () => {
    started();
    approveSpecOnDisk(root, "banner", "requirements", 12);
    approveSpecOnDisk(root, "banner", "design", 13);
    const req = join(specFolder(root, "banner"), "requirements.md");
    expect(existsSync(req)).toBe(true);
    const res = editSpecOnDisk(root, "banner", { requirements: "Show a different notice." }, 20);
    expect(res.spec?.approved).toEqual({});
    expect(existsSync(req)).toBe(false);
  });
});

describe("parseSpecTasks", () => {
  it("reads a well-formed list and refuses a wrong shape", () => {
    expect(parseSpecTasks([{ title: "t", scope: "s", acceptance: ["a"] }])).toEqual([
      { title: "t", scope: "s", acceptance: ["a"] },
    ]);
    expect(parseSpecTasks("nope")).toBeNull();
    expect(parseSpecTasks([{ title: "t", scope: "s" }])).toBeNull();
    expect(parseSpecTasks([null])).toBeNull();
  });
});

describe("spec control messages", () => {
  function control(
    msg: Record<string, unknown>,
  ): Promise<{ sent: Array<Record<string, unknown>>; handled: boolean }> {
    const sent: Array<Record<string, unknown>> = [];
    return handleCodeExtraMessage(
      msg as { type: string } & Record<string, unknown>,
      (payload) => sent.push(payload),
      { root },
    ).then((handled) => ({ sent, handled }));
  }

  it("creates, edits, approves and lists specs through the phone messages", async () => {
    const created = await control({ type: "spec_create", slug: "banner", title: "Banner" });
    expect(created.handled).toBe(true);
    expect(created.sent[0]).toMatchObject({ type: "spec_result", ok: true });

    const edited = await control({
      type: "spec_edit",
      slug: "banner",
      requirements: "Show a notice.",
      design: "One component.",
      tasks: [
        {
          title: "Add the banner",
          scope: "packages/host/src/banner.ts",
          acceptance: ["banner shows"],
        },
      ],
    });
    expect(edited.sent[0]).toMatchObject({ ok: true });

    const wrong = await control({ type: "spec_approve", slug: "banner", stage: "design" });
    expect(wrong.sent[0]).toMatchObject({
      ok: false,
      error: "Approve requirements first, then design.",
    });

    await control({ type: "spec_approve", slug: "banner", stage: "requirements" });
    await control({ type: "spec_approve", slug: "banner", stage: "design" });
    const tasks = await control({ type: "spec_approve", slug: "banner", stage: "tasks" });
    expect(tasks.sent[0]).toMatchObject({ ok: true, board: { added: 1, skipped: 0 } });

    const listed = await control({ type: "spec_list" });
    expect(listed.sent[0]).toEqual({ type: "spec_list_result", slugs: ["banner"] });

    const got = await control({ type: "spec_get", slug: "banner" });
    expect(got.sent[0]).toMatchObject({ ok: true, next: null });
  });

  it("refuses an unknown stage and a task list of the wrong shape", async () => {
    await control({ type: "spec_create", slug: "banner", title: "Banner" });
    const stage = await control({ type: "spec_approve", slug: "banner", stage: "launch" });
    expect(stage.sent[0]).toMatchObject({ ok: false });
    const shape = await control({ type: "spec_edit", slug: "banner", tasks: "nope" });
    expect(shape.sent[0]).toMatchObject({
      ok: false,
      error: "Tasks need a title, a scope and acceptance lines.",
    });
  });
});
