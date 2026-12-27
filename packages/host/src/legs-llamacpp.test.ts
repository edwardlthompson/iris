import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEG_CATALOG } from "./legs.js";
import {
  readSelectedLlamacppModel,
  selectLlamacppModel,
  uninstallSelectedLlamacppModel,
} from "./llamacpp-install.js";

describe("llama.cpp leg card and uninstall helper", () => {
  it("lists llama.cpp (local) in LEG_CATALOG alongside Ollama", () => {
    const ids = LEG_CATALOG.map((l) => l.id);
    expect(ids).toContain("llamacpp");
    expect(ids).toContain("ollama");
    expect(LEG_CATALOG.find((l) => l.id === "llamacpp")?.label).toBe("llama.cpp (local)");
  });

  it("uninstalls the selected GGUF and clears llamacpp-selected.json", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-llamacpp-uninst-"));
    try {
      const gguf = join(home, "Muse-Glimmer-1.5-30B-Q4_K_M.gguf");
      writeFileSync(gguf, "fake-weights", "utf8");
      selectLlamacppModel(
        {
          modelId: "muse-glimmer-1.5-30b",
          modelPath: gguf,
          sha256: "0".repeat(64),
        },
        home,
      );
      expect(readSelectedLlamacppModel(home)?.modelId).toBe("muse-glimmer-1.5-30b");
      const res = uninstallSelectedLlamacppModel(home);
      expect(res.ok).toBe(true);
      expect(existsSync(gguf)).toBe(false);
      expect(readSelectedLlamacppModel(home)).toBeNull();
      expect(uninstallSelectedLlamacppModel(home).ok).toBe(false);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
