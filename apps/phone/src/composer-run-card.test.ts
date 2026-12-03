import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const css = ["css/remote-a.css", "css/remote-b.css"]
  .map((f) => readFileSync(join(www, f), "utf8"))
  .join("\n");

/** The declarations of the first rule whose selector is exactly `selector`, starting its own line. Empty when none. */
function declarationsOf(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`^\\s*${escaped}\\s*\\{([^}]*)\\}`, "m").exec(css);
  return match ? match[1] : "";
}

describe("the composer keeps the text box and Send together", () => {
  it("keeps a small gap between the text box and the Send row", () => {
    expect(declarationsOf(".row.composer")).toMatch(/gap:\s*6px\s*;/);
  });

  it("floats the dictation note above the composer, so it reserves no line between the box and Send", () => {
    expect(declarationsOf("#dictateNote")).toMatch(/position:\s*absolute/);
  });

  it("takes no space while the dictation note is empty", () => {
    expect(declarationsOf("#dictateNote:empty")).toMatch(/display:\s*none/);
  });

  it("anchors the dictation note to the footer", () => {
    expect(declarationsOf("footer")).toMatch(/position:\s*relative/);
  });
});

describe("the run card keeps Stop in view", () => {
  it("lets a long stage title shrink with an ellipsis instead of pushing Stop out", () => {
    const title = declarationsOf(".runTitle");
    expect(title).toMatch(/min-width:\s*0/);
    expect(title).toMatch(/text-overflow:\s*ellipsis/);
    expect(title).toMatch(/overflow:\s*hidden/);
    expect(title).not.toMatch(/flex:\s*none/);
  });

  it("never shrinks Stop", () => {
    expect(declarationsOf(".runStop")).toMatch(/flex:\s*none/);
  });

  it("keeps Stop compact (22 px), so the pinned run card stays about half its old height", () => {
    expect(declarationsOf(".runStop")).toMatch(/min-height:\s*22px/);
  });
});

describe("edit lines wrap inside the column", () => {
  it("stacks an edit's header above its lines, so the lines take the column's width", () => {
    expect(declarationsOf(".as-edit")).toMatch(/flex-direction:\s*column/);
  });

  it("wraps a long file path instead of running it off the edit", () => {
    const file = declarationsOf(".as-edit .as-file");
    expect(file).toMatch(/overflow-wrap:\s*anywhere/);
    expect(file).not.toMatch(/white-space:\s*nowrap/);
  });

  it("lets an edit line's text shrink below its width, so it wraps", () => {
    expect(declarationsOf(".as-body .ln span")).toMatch(/min-width:\s*0/);
  });
});
