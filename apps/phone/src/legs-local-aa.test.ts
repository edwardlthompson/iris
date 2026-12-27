import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  isTooBigLocal,
  legsListHtml,
  localRowHtml,
  localSortChipsHtml,
} from "../www/legs-list-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

// An AA-scored open-weight model with no install source: its size is an estimate and it cannot be installed from Iris.
const aaFits = {
  id: "aa:qwen327b",
  label: "Qwen: Qwen3.5-27B",
  aaScore: 32.2,
  backrestScore: null,
  paramsB: 27.8,
  diskGb: 17,
  vramGb: 19,
  sizeKnown: true,
  sizeEstimated: true,
  feasible: true,
  tooBig: false,
  retired: false,
  installed: false,
  installable: false,
  source: "huggingface",
};
const aaTooBig = {
  ...aaFits,
  id: "aa:glm45air",
  label: "GLM 4.5 Air",
  aaScore: 20.5,
  paramsB: 110.5,
  diskGb: 67.4,
  vramGb: 69.4,
  feasible: false,
  tooBig: true,
};
const aaUnknown = {
  ...aaFits,
  id: "aa:mystery",
  label: "Mystery Open",
  aaScore: 5,
  paramsB: null,
  diskGb: null,
  vramGb: null,
  sizeKnown: false,
  sizeEstimated: false,
  feasible: false,
  tooBig: false,
};
const aaRetired = { ...aaFits, id: "aa:old", label: "Retired Open", aaScore: 12.9, retired: true };
// A catalog model that fits and can be installed, and one that is too big, both from the existing catalog path.
const catFits = {
  id: "gemma",
  label: "Gemma 4 26B-A4B",
  aaScore: 19.3,
  backrestScore: 89.4,
  vramGb: 16,
  diskGb: 15.5,
  installed: false,
  feasible: true,
  source: "huggingface",
};
const catTooBig = {
  ...catFits,
  id: "huge",
  label: "Huge 400B",
  feasible: false,
  vramGb: 300,
  diskGb: 250,
};
const catInstalledTooBig = {
  ...catTooBig,
  id: "huge-on-disk",
  label: "On Disk 400B",
  installed: true,
};

describe("an AA-scored local model row", () => {
  it("says it cannot be installed yet when it fits, and has no Install button", () => {
    const html = localRowHtml(aaFits);
    expect(html).toContain('<span class="legAct off">No install yet</span>');
    expect(html).not.toContain("data-install-local");
    expect(html).toContain("Open weights");
  });

  it("marks its size as an estimate and shows an empty Est when there is no harness score", () => {
    const html = localRowHtml(aaFits);
    expect(html).toContain('<span class="sub legMetrics">');
    expect(html).toContain('<span class="legCellK">AA </span>32.2</span>');
    expect(html).toContain('<span class="legCellK">Est </span>—</span>');
    expect(html).toContain('<span class="legCellK">VRAM </span>≈ 19 GB</span>');
    expect(html).toContain('<span class="legCellK">Disk </span>≈ 17 GB</span>');
  });

  it("shows Too big for a known size that does not fit", () => {
    const html = localRowHtml(aaTooBig);
    expect(html).toContain('<span class="legAct off">Too big</span>');
    expect(html).not.toContain("<button");
  });

  it("shows Size unknown, never Too big, when the parameter count is not published", () => {
    const html = localRowHtml(aaUnknown);
    expect(html).toContain('<span class="legAct off">Size unknown</span>');
    expect(html).not.toContain("Too big");
    expect(html).toContain('<span class="legCellK">VRAM </span>—</span>');
    expect(html).toContain('<span class="legCellK">Disk </span>—</span>');
  });

  it("tags a retired model so an old score is not mistaken for a current one", () => {
    expect(localRowHtml(aaRetired)).toContain('<span class="tag legBadge">Retired</span>');
  });

  it("keeps the catalog's own Install and HF GGUF tag unchanged", () => {
    const html = localRowHtml(catFits);
    expect(html).toContain('data-install-local="gemma"');
    expect(html).toContain("HF GGUF");
    expect(html).not.toContain("Open weights");
  });
});

describe("the too big test", () => {
  it("is true only for a known size that does not fit and is not installed", () => {
    expect(isTooBigLocal(aaTooBig)).toBe(true);
    expect(isTooBigLocal(catTooBig)).toBe(true);
    expect(isTooBigLocal(aaFits)).toBe(false);
    expect(isTooBigLocal(aaUnknown)).toBe(false);
    expect(isTooBigLocal(catInstalledTooBig)).toBe(false);
  });
});

describe("the Hide too big toggle", () => {
  it("offers the toggle beside the sort chips, off by default", () => {
    const chips = localSortChipsHtml("aa", "desc");
    expect(chips).toContain('data-hide-too-big aria-pressed="false"');
    expect(chips).toContain("Hide too big");
    expect(chips).toContain('data-local-sort="aa"');
  });

  it("shows the toggle pressed when it is on", () => {
    expect(localSortChipsHtml("aa", "desc", { hideTooBig: true })).toContain(
      'data-hide-too-big aria-pressed="true"',
    );
  });

  it("hides too-big rows when on, and keeps fitting, unknown-size and installed rows", () => {
    const html = legsListHtml({
      legs: [],
      localModels: [aaFits, aaTooBig, aaUnknown, catTooBig, catInstalledTooBig, catFits],
      hideTooBig: true,
    });
    expect(html).not.toContain("GLM 4.5 Air");
    expect(html).not.toContain("Huge 400B");
    expect(html).toContain("Qwen: Qwen3.5-27B");
    expect(html).toContain("Mystery Open");
    expect(html).toContain("On Disk 400B");
    expect(html).toContain('data-install-local="gemma"');
  });

  it("says how many too-big models it hid", () => {
    const html = legsListHtml({
      legs: [],
      localModels: [aaFits, aaTooBig, catTooBig],
      hideTooBig: true,
    });
    expect(html).toContain('<div class="hint legHidden">2 too big hidden</div>');
  });

  it("shows every model when the toggle is off", () => {
    const html = legsListHtml({
      legs: [],
      localModels: [aaFits, aaTooBig, catTooBig],
      hideTooBig: false,
    });
    expect(html).toContain("GLM 4.5 Air");
    expect(html).toContain("Huge 400B");
    expect(html).not.toContain("legHidden");
  });
});

describe("the Legs sheet wires the toggle", () => {
  it("keeps the hide state in the sheet and reads the toggle's click", () => {
    const src = readFileSync(join(www, "tools-ui.js"), "utf8");
    expect(src).toContain("localHideTooBig");
    expect(src).toContain("[data-hide-too-big]");
    expect(src).toContain("hideTooBig: localHideTooBig");
  });
});
