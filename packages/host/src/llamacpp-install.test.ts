import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { LlamacppCatalogEntry } from "./llamacpp-catalog.js";
import {
  downloadAndInstallLlamacppModel,
  readSelectedLlamacppModel,
  selectLlamacppModel,
} from "./llamacpp-install.js";

const dirs: string[] = [];
function tempHome(): string {
  const d = mkdtempSync(join(tmpdir(), "iris-llamacpp-inst-"));
  dirs.push(d);
  return d;
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function fixtureEntry(bytes: Uint8Array, sha256: string): LlamacppCatalogEntry {
  return {
    id: "muse-glimmer-1.5-30b",
    label: "Muse Glimmer 1.5 30B",
    licence: "Apache 2.0",
    params: "30B",
    quant: "Q4_K_M",
    sizeBytes: bytes.byteLength,
    source: {
      repo: "bartowski/Muse-Glimmer-1.5-30B-GGUF",
      commit: "3c3ccdaf7ac7a143554f67852ad2979e7ceb3733",
      file: "test-model.gguf",
      sizeBytes: bytes.byteLength,
      sha256,
    },
    minFreeVramGb: 20,
  };
}

describe("llamacpp download, verify, install and select (S92-06 / brief S91-06)", () => {
  it("downloads to 100%, verifies checksum, installs into modelsDir, and selects the model", async () => {
    const home = tempHome();
    const payload = Buffer.from("gguf-stub-bytes-for-test");
    const sha = createHash("sha256").update(payload).digest("hex");
    const entry = fixtureEntry(payload, sha);
    const pcts: number[] = [];

    const res = await downloadAndInstallLlamacppModel(entry, {
      irisHome: home,
      fetchFn: (async () => new Response(payload, { status: 200 })) as unknown as typeof fetch,
      onProgress: (p) => pcts.push(p.pct),
    });
    expect(res.ok).toBe(true);
    expect(pcts[pcts.length - 1]).toBe(100);
    if (res.ok) {
      expect(existsSync(res.modelPath)).toBe(true);
      expect(readFileSync(res.modelPath)).toEqual(payload);
    }
    expect(readSelectedLlamacppModel(home)?.modelId).toBe("muse-glimmer-1.5-30b");
  });

  it("deletes the partial file and reports on checksum mismatch", async () => {
    const home = tempHome();
    const payload = Buffer.from("corrupted-gguf-payload");
    const entry = fixtureEntry(payload, "0".repeat(64));

    const res = await downloadAndInstallLlamacppModel(entry, {
      irisHome: home,
      fetchFn: (async () => new Response(payload, { status: 200 })) as unknown as typeof fetch,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.deleted).toBe(true);
      expect(res.reason).toMatch(/Checksum mismatch/i);
    }
    expect(existsSync(join(home, "models", "llamacpp", "test-model.gguf"))).toBe(false);
    expect(existsSync(join(home, "models", "llamacpp", "test-model.gguf.part"))).toBe(false);
  });

  it("clears the first selection when selecting a second model (single-model invariant)", () => {
    const home = tempHome();
    selectLlamacppModel({ modelId: "first", modelPath: "/a.gguf", sha256: "a".repeat(64) }, home);
    expect(readSelectedLlamacppModel(home)?.modelId).toBe("first");
    selectLlamacppModel({ modelId: "second", modelPath: "/b.gguf", sha256: "b".repeat(64) }, home);
    const sel = readSelectedLlamacppModel(home);
    expect(sel?.modelId).toBe("second");
    expect(sel?.modelPath).toBe("/b.gguf");
  });
});
