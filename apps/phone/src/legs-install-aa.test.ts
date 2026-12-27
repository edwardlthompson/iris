import { describe, expect, it } from "vitest";
import { installCancelHtml, localRowHtml } from "../www/legs-list-model.js";

const aaRow = (over: Record<string, unknown> = {}) => ({
  id: "aa:qwen3627b",
  label: "Qwen3.6 27B",
  aaScore: 41.2,
  backrestScore: 50,
  vramGb: 17.4,
  diskGb: 15.4,
  sizeKnown: true,
  sizeEstimated: false,
  feasible: true,
  installed: false,
  installable: true,
  installRef: "hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS",
  source: "huggingface",
  ...over,
});

describe("an Artificial Analysis row with a fitting build can be installed from the Legs sheet", () => {
  it("offers Install, not No install yet, when the row has a build that fits", () => {
    const html = localRowHtml(aaRow());
    expect(html).toContain('data-install-local="aa:qwen3627b"');
    expect(html).not.toContain("No install yet");
  });

  it("offers Uninstall once Ollama lists the row's reference", () => {
    const html = localRowHtml(aaRow({ installed: true }));
    expect(html).toContain('data-uninstall-local="aa:qwen3627b"');
    expect(html).not.toContain("data-install-local");
  });

  it("still says No install yet for a row with no build to pull", () => {
    const html = localRowHtml(aaRow({ installable: false, installRef: null }));
    expect(html).toContain("No install yet");
    expect(html).not.toContain("data-install-local");
  });
});

describe("the install progress window can cancel a running install", () => {
  it("draws a Cancel install button that names the model it stops", () => {
    const html = installCancelHtml("hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS");
    expect(html).toContain("Cancel install");
    expect(html).toContain('data-cancel-install="hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS"');
  });
});
