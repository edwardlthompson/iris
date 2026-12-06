import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const ROOT = new URL("..", import.meta.url);

function read(name) {
  return readFileSync(new URL(name, ROOT), "utf8");
}

describe("image-size override floor", () => {
  it("keeps image-size on the patched 2.x line", () => {
    const workspace = read("pnpm-workspace.yaml");
    const lock = read("pnpm-lock.yaml");
    assert.match(workspace, /image-size:\s*"\^2\.0\.3"/);
    assert.equal(lock.includes("image-size@1."), false);
    assert.match(lock, /image-size@2\./);
    assert.doesNotMatch(lock, /image-size:\s*1\./);
  });
});
