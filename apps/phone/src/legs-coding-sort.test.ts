import { describe, expect, it } from "vitest";
import { legsListHtml, localSortChipsHtml, sortLocalModels } from "../www/legs-list-model.js";

// A local model as the host sends it. Qwen 3.5 27B is the case the owner saw: AA publishes a coding index for it and no
// Intelligence Index, so under the AA sort it sank below every scored row.
const row = (id: string, label: string, over: Record<string, unknown> = {}) => ({
  id,
  label,
  aaScore: null,
  codingScore: null,
  backrestScore: null,
  vramGb: 17,
  diskGb: 15,
  feasible: true,
  sizeKnown: true,
  installed: false,
  installable: true,
  pull: "ollama",
  source: "huggingface",
  ...over,
});

const qwen35 = row("aa:qwen3527b", "Qwen: Qwen3.5-27B", { codingScore: 32.2 });
const muse = row("aa:muse", "Meta: Muse Glimmer 1.5", { aaScore: 31 });
const scoredHigh = row("aa:deepseek", "DeepSeek: V4.1 Flash", {
  aaScore: 40,
  codingScore: 30.3,
  feasible: false,
  installable: false,
});
const coder = row("aa:coder", "Qwen: Qwen3 Coder 30B", { codingScore: 15.2 });
const bare = row("aa:bare", "Plain Model");

describe("the Coding sort", () => {
  it("adds a Coding chip beside AA, so a coding-only score can be sorted on", () => {
    const html = localSortChipsHtml("aa", "desc");
    expect(html).toContain('data-local-sort="coding"');
    expect(html.indexOf('data-local-sort="aa"')).toBeLessThan(
      html.indexOf('data-local-sort="coding"'),
    );
  });

  it("sorts by the coding score, highest first, with unscored rows last", () => {
    const order = sortLocalModels([bare, muse, coder, qwen35, scoredHigh], "coding", "desc").map(
      (m) => m.label,
    );
    expect(order.slice(0, 3)).toEqual([
      "Qwen: Qwen3.5-27B",
      "DeepSeek: V4.1 Flash",
      "Qwen: Qwen3 Coder 30B",
    ]);
    expect(order.slice(3)).toEqual(["Meta: Muse Glimmer 1.5", "Plain Model"]);
  });

  it("breaks coding ties by the AA score", () => {
    const a = row("aa:a", "Tie A", { codingScore: 20, aaScore: 10 });
    const b = row("aa:b", "Tie B", { codingScore: 20, aaScore: 30 });
    expect(sortLocalModels([a, b], "coding", "desc").map((m) => m.label)).toEqual([
      "Tie B",
      "Tie A",
    ]);
  });

  it("with Hide too big on, puts Qwen 3.5 27B first when it sorts by coding", () => {
    const html = legsListHtml({
      localModels: [qwen35, muse, scoredHigh, coder, bare],
      localSortCol: "coding",
      localSortDir: "desc",
      hideTooBig: true,
    });
    const first = html.indexOf("Qwen: Qwen3.5-27B");
    expect(first).toBeGreaterThan(-1);
    // The too-big DeepSeek row is hidden, and the first visible row is the coding leader.
    expect(html).not.toContain("DeepSeek: V4.1 Flash");
    expect(html.indexOf("Qwen: Qwen3.5-27B")).toBeLessThan(html.indexOf("Qwen: Qwen3 Coder 30B"));
  });
});
