import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hasFrontMatterDescription,
  parityProblems,
  repoParity,
  scriptPaths,
} from "./check-command-parity.mjs";

const WITH_FRONT_MATTER = '---\ndescription: "A command"\n---\n# Title\n\nBody.\n';

test("every Cursor command has a Claude counterpart, unless it is Cursor's own", () => {
  const problems = parityProblems({
    cursor: new Map([
      ["adr", "# ADR"],
      ["plan", "# Plan"],
    ]),
    claude: new Map([["adr", WITH_FRONT_MATTER]]),
    pathExists: () => true,
  });
  assert.deepEqual(problems, ["plan: missing in .claude/commands"]);
});

test("every Claude command has a Cursor counterpart, unless it is Claude's own", () => {
  const problems = parityProblems({
    cursor: new Map([["adr", "# ADR"]]),
    claude: new Map([
      ["adr", WITH_FRONT_MATTER],
      ["save-state", WITH_FRONT_MATTER],
      ["extra", WITH_FRONT_MATTER],
    ]),
    pathExists: () => true,
  });
  assert.deepEqual(problems, ["extra: missing in .cursor/commands"]);
});

test("a Claude command needs front matter that names a description", () => {
  const problems = parityProblems({
    cursor: new Map([
      ["adr", "# ADR"],
      ["plan", "# Plan"],
    ]),
    claude: new Map([
      ["adr", "# ADR\n"],
      ["plan", "---\nname: plan\n---\n# Plan\n"],
    ]),
    pathExists: () => true,
  });
  assert.deepEqual(problems, [
    "adr: .claude/commands needs front matter with a description",
    "plan: .claude/commands needs front matter with a description",
  ]);
});

test("front matter counts only when it holds a description", () => {
  assert.equal(hasFrontMatterDescription('---\ndescription: "Ship it"\n---\n'), true);
  assert.equal(hasFrontMatterDescription("---\ndescription:\n---\n"), false);
  assert.equal(hasFrontMatterDescription("# No front matter\ndescription: x"), false);
});

test("a scripts/ path that a command names must exist", () => {
  const problems = parityProblems({
    cursor: new Map([["gates", "Run `python3 scripts/agent-run.py gates`, then scripts/gone.mjs."]]),
    claude: new Map([["gates", WITH_FRONT_MATTER]]),
    pathExists: (path) => path === "scripts/agent-run.py",
  });
  assert.deepEqual(problems, ["gates: names scripts/gone.mjs, which does not exist"]);
});

test("reads the scripts/ paths a command names, not paths under other folders", () => {
  assert.deepEqual(scriptPaths("Run scripts/check.mjs, then scripts/lib/x.py."), [
    "scripts/check.mjs",
    "scripts/lib/x.py",
  ]);
  assert.deepEqual(scriptPaths("See packages/scripts/x.mjs and the scripts/ folder."), []);
});

test("the repo's Claude and Cursor command sets agree", () => {
  assert.deepEqual(repoParity(), []);
});
