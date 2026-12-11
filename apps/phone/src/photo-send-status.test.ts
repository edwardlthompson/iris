import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const boot = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "www", "boot.js"),
  "utf8",
);

describe("the send status counts the photos sent with a prompt", () => {
  it("reads the photo count after the prompt is sent and shows it in the status line", () => {
    expect(boot).toContain("const photoCount = payload.images?.length ?? 0;");
    expect(boot).toContain("`${photoNote}…`");
  });
});
