import { describe, expect, it } from "vitest";
import { localRowHtml } from "../www/legs-list-model.js";

// A local row with no AA Intelligence Index still shows AA's coding-agent score, so the owner can see it (Qwen 3.5 27B
// is 32.2 on the coding index; its Intelligence Index is not published). Such a row also counts as scored for the
// "No AA score" switch.
const qwen35 = {
  id: "aa:qwen3527b",
  label: "Qwen: Qwen3.5-27B",
  aaScore: null,
  codingScore: 32.2,
  paramsB: 27.78,
  diskGb: 15,
  vramGb: 17,
  sizeKnown: true,
  sizeEstimated: false,
  feasible: true,
  tooBig: false,
  retired: false,
  build: { repo: "unsloth/Qwen3.5-27B-GGUF", quant: "IQ4_XS", bytes: 14977484704 },
  installRef: "hf.co/unsloth/Qwen3.5-27B-GGUF:IQ4_XS",
  installed: false,
  installable: true,
  source: "huggingface",
};

describe("the local row shows the AA coding-agent score", () => {
  it("shows Coding beside AA when AA publishes a coding score but no Intelligence Index", () => {
    const html = localRowHtml(qwen35);
    expect(html).toContain('<span class="legCellK">AA </span>—</span>');
    expect(html).toContain('<span class="legCellK">Coding </span>32.2</span>');
  });

  it("keeps the aligned Coding column with an em-dash when AA publishes none", () => {
    const html = localRowHtml({ ...qwen35, codingScore: null });
    expect(html).toContain('<span class="legCellK">Coding </span>—</span>');
  });

  it("a row with a coding score is not greyed out by the no-AA-score switch", () => {
    const html = localRowHtml(qwen35, { noScoreOff: true });
    expect(html).not.toContain("No AA score");
    expect(html).toContain("data-install-local");
  });

  it("a row with neither score is still greyed out by the switch", () => {
    const html = localRowHtml({ ...qwen35, codingScore: null }, { noScoreOff: true });
    expect(html).toContain("No AA score");
  });
});
