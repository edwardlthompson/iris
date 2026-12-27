import { describe, expect, it } from "vitest";
import { localRowHtml } from "../www/legs-list-model.js";

// A local build Ollama cannot pull has no Install button. Its action says why, and links to the model's Hugging Face page,
// where the owner can read the licence and download the file by hand. A build that Ollama pulls keeps its Install button.
const muse = {
  id: "aa:museglimmer15",
  label: "Meta: Muse Glimmer 1.5",
  aaScore: 31,
  codingScore: null,
  paramsB: 29.78,
  diskGb: 15.7,
  vramGb: 17.7,
  sizeKnown: true,
  sizeEstimated: false,
  feasible: true,
  tooBig: false,
  retired: false,
  build: { repo: "meta-models/Muse-Glimmer-1.5-30B-GGUF", quant: "Q4_K", bytes: 15686273440 },
  installRef: null,
  installed: false,
  installable: false,
  pull: "no-tag",
  source: "huggingface",
};

describe("a local build that Ollama cannot pull", () => {
  it("says No Ollama tag and links to its Hugging Face page, with no Install button", () => {
    const html = localRowHtml(muse, {});
    expect(html).toContain("No Ollama tag");
    expect(html).toContain('href="https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-GGUF"');
    expect(html).not.toContain("data-install-local");
  });

  it("a sharded build says Sharded GGUF and links to the repo", () => {
    const html = localRowHtml(
      {
        ...muse,
        pull: "sharded",
        build: { ...muse.build, repo: "unsloth/DeepSeek-V4.1-Flash-1214-GGUF" },
      },
      {},
    );
    expect(html).toContain("Sharded GGUF");
    expect(html).toContain('href="https://huggingface.co/unsloth/DeepSeek-V4.1-Flash-1214-GGUF"');
    expect(html).not.toContain("data-install-local");
  });

  it("a build too big for this device still says Too big, with no link", () => {
    const html = localRowHtml({ ...muse, pull: "sharded", feasible: false, tooBig: true }, {});
    expect(html).toContain("Too big");
    expect(html).not.toContain("huggingface.co");
  });

  it("a model with no build says No install yet, with no link", () => {
    const html = localRowHtml(
      { ...muse, pull: null, build: null, installable: false, installRef: null },
      {},
    );
    expect(html).toContain("No install yet");
    expect(html).not.toContain("huggingface.co");
  });
});

describe("a local build that Ollama pulls", () => {
  it("keeps its Install button and no reason label", () => {
    const html = localRowHtml(
      {
        ...muse,
        pull: "ollama",
        installable: true,
        installRef: "hf.co/meta-models/Muse-Glimmer-1.5-30B-GGUF:Q4_K",
      },
      {},
    );
    expect(html).toContain("data-install-local");
    expect(html).not.toContain("No Ollama tag");
  });
});
