import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inspectDocumentTool } from "./pool-doc-inspect.js";

const hasPil = (() => {
  try {
    execFileSync("python", ["-c", "import PIL"], { windowsHide: true, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

// Packs a minimal .pptx: one slide part per key, each holding one DrawingML paragraph per line of text.
const DECK_PY = [
  "import json, sys, zipfile",
  "slides = json.loads(sys.argv[2])",
  "z = zipfile.ZipFile(sys.argv[1], 'w')",
  "for num, lines in slides.items():",
  "    paras = ''.join('<a:p><a:r><a:t>%s</a:t></a:r></a:p>' % t for t in lines)",
  '    xml = (\'<?xml version="1.0" encoding="UTF-8"?>\'',
  "           '<p:sld xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\"'",
  "           ' xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\">'",
  "           '<p:cSld><p:spTree><p:sp><p:txBody>' + paras + '</p:txBody></p:sp></p:spTree></p:cSld></p:sld>')",
  "    z.writestr('ppt/slides/slide%s.xml' % num, xml)",
  "z.close()",
].join("\n");

describe("inspect_document: PPTX decks (A-013)", () => {
  let dir = "";
  let script = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-pptx-"));
    script = join(dir, "pack-deck.py");
    writeFileSync(script, DECK_PY);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("reads each slide's text in slide order, numbering slides from their file names", async () => {
    const slides = { 1: ["Quarterly review", "Revenue up"], 2: ["Hiring plan"], 10: ["Appendix"] };
    execFileSync("python", [script, join(dir, "deck.pptx"), JSON.stringify(slides)], {
      windowsHide: true,
    });
    const out = await inspectDocumentTool("deck.pptx", undefined, dir);
    expect(out).toBe(
      "## Slide 1\nQuarterly review\nRevenue up\n\n## Slide 2\nHiring plan\n\n## Slide 10\nAppendix",
    );
  });

  it("says when a .pptx file is not a readable deck", async () => {
    writeFileSync(join(dir, "broken.pptx"), "not a zip file");
    const out = await inspectDocumentTool("broken.pptx", undefined, dir);
    expect(out).toContain("PPTX broken.pptx");
    expect(out).toContain("unable to parse XML");
  });

  it("rejects a deck path outside the locked repo", async () => {
    expect(await inspectDocumentTool("../deck.pptx", undefined, dir)).toBe(
      "Rejected: path must stay inside the locked repo.",
    );
  });
});

describe("inspect_document: image diff (A-015)", () => {
  let dir = "";
  let script = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-imgdiff-"));
    script = join(dir, "make-png.py");
    writeFileSync(
      script,
      [
        "import sys",
        "from PIL import Image",
        "w, h, x, y, out1, out2 = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5], sys.argv[6]",
        "a = Image.new('RGBA', (w, h), (10, 20, 30, 255))",
        "b = Image.new('RGBA', (w, h), (10, 20, 30, 255))",
        "if x >= 0:",
        "    b.putpixel((x, y), (200, 20, 30, 255))",
        "a.save(out1)",
        "b.save(out2)",
      ].join("\n"),
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it.runIf(hasPil)(
    "reports identical images with a zero score, not as a size mismatch",
    async () => {
      execFileSync(
        "python",
        [script, "4", "4", "-1", "0", join(dir, "a.png"), join(dir, "b.png")],
        {
          windowsHide: true,
        },
      );
      const out = await inspectDocumentTool("a.png", "b.png", dir);
      expect(out).toContain("diff_score=0");
      expect(out).toContain("changed_pixels=0/16");
      expect(out).toContain("bbox=None");
      expect(out).not.toContain("diff_score=-1");
    },
  );

  it.runIf(hasPil)("counts the changed pixels and gives their bounding box", async () => {
    execFileSync("python", [script, "4", "4", "2", "1", join(dir, "a.png"), join(dir, "b.png")], {
      windowsHide: true,
    });
    const out = await inspectDocumentTool("a.png", "b.png", dir);
    expect(out).toContain("changed_pixels=1/16");
    expect(out).toContain("bbox=(2, 1, 3, 2)");
  });

  it.runIf(hasPil)("keeps -1 as the score for two images of different sizes", async () => {
    execFileSync("python", [script, "4", "4", "-1", "0", join(dir, "a.png"), join(dir, "b.png")], {
      windowsHide: true,
    });
    execFileSync(
      "python",
      [
        "-c",
        "from PIL import Image; import sys; Image.new('RGBA', (5, 4)).save(sys.argv[1])",
        join(dir, "c.png"),
      ],
      { windowsHide: true },
    );
    const out = await inspectDocumentTool("a.png", "c.png", dir);
    expect(out).toContain("diff_score=-1");
  });
});
