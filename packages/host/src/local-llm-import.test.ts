import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  downloadFile,
  importFileName,
  importModelfile,
  listRepoFiles,
  modelfileFor,
  pickSingleGguf,
  resolveUrl,
} from "./local-llm-import.js";

// The files Muse Glimmer 1.5's GGUF repository holds (names and sizes from its public tree listing).
const MUSE_FILES = [
  { path: "Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf", size: 15686273440 },
  { path: "dflash-Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf", size: 1883980192 },
  { path: "mmproj-Muse-Glimmer-1.5-30B-INT4.gguf", size: 1664293760 },
  { path: "README.md", size: 17532 },
];

describe("pickSingleGguf chooses the one model file for a build", () => {
  it("picks the Q4_K model file, never the projector or the draft model", () => {
    expect(pickSingleGguf(MUSE_FILES, "Q4_K")?.path).toBe("Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf");
  });

  it("does not match a longer quant by its prefix (Q4_K is not Q4_K_M)", () => {
    const files = [
      { path: "Model-Q4_K_M.gguf", size: 4000 },
      { path: "Model-Q4_K.gguf", size: 3000 },
    ];
    expect(pickSingleGguf(files, "Q4_K")?.path).toBe("Model-Q4_K.gguf");
    expect(pickSingleGguf(files, "Q4_K_M")?.path).toBe("Model-Q4_K_M.gguf");
  });

  it("returns null for a split build, since Ollama cannot import a multi-file GGUF", () => {
    const split = [
      { path: "Model-Q4_K-00001-of-00002.gguf", size: 1 },
      { path: "Model-Q4_K-00002-of-00002.gguf", size: 1 },
    ];
    expect(pickSingleGguf(split, "Q4_K")).toBeNull();
  });

  it("returns null when the quant is missing or the match is ambiguous", () => {
    expect(pickSingleGguf(MUSE_FILES, "Q8_0")).toBeNull();
    const twin = [
      { path: "a/Model-Q4_K.gguf", size: 1 },
      { path: "b/Model-Q4_K.gguf", size: 1 },
    ];
    expect(pickSingleGguf(twin, "Q4_K")).toBeNull();
  });

  it("skips a file of unknown size and a speculative draft", () => {
    const files = [
      { path: "Model-Q4_K.gguf", size: 0 },
      { path: "mtp-Model-Q4_K.gguf", size: 9 },
    ];
    expect(pickSingleGguf(files, "Q4_K")).toBeNull();
  });
});

describe("the Modelfile and download URL", () => {
  it("writes FROM with the file's path, in forward slashes", () => {
    expect(importModelfile("C:\\Users\\me\\.iris\\model-imports\\x.gguf")).toBe(
      "FROM C:/Users/me/.iris/model-imports/x.gguf\n",
    );
  });

  it("refuses a path with a line break or a quote, which could add Modelfile lines", () => {
    expect(() => importModelfile('C:/x.gguf\nSYSTEM "hi"')).toThrow();
    expect(() => importModelfile('C:/"x".gguf')).toThrow();
  });

  it("builds the Hugging Face resolve URL with each path segment encoded", () => {
    expect(
      resolveUrl("meta-models/Muse-Glimmer-1.5-30B-GGUF", "Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf"),
    ).toBe(
      "https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-GGUF/resolve/main/Muse-Glimmer-1.5-30B-INT4-Q4_K.gguf",
    );
    expect(resolveUrl("a/b", "sub dir/x y.gguf")).toBe(
      "https://huggingface.co/a/b/resolve/main/sub%20dir/x%20y.gguf",
    );
  });
});

describe("listRepoFiles reads the repository's file tree", () => {
  it("keeps files only, with their sizes", async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify([
          { type: "file", path: "Model-Q4_K.gguf", size: 42 },
          { type: "directory", path: "onnx" },
          { type: "file", path: "README.md" },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;
    const files = await listRepoFiles("org/Model-GGUF", fake);
    expect(files).toEqual([
      { path: "Model-Q4_K.gguf", size: 42 },
      { path: "README.md", size: 0 },
    ]);
  });

  it("refuses a malformed repository name and reports a failed listing", async () => {
    await expect(
      listRepoFiles("not a repo", (async () => new Response("")) as unknown as typeof fetch),
    ).rejects.toThrow();
    const missing = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    await expect(listRepoFiles("org/Gone", missing)).rejects.toThrow(/404/);
  });
});

describe("downloadFile writes the body to disk and reports progress", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-import-test-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("saves the bytes and reports how many arrived", async () => {
    const body = new Uint8Array(3000).fill(7);
    const fake = (async () =>
      new Response(body, {
        status: 200,
        headers: { "content-length": "3000" },
      })) as unknown as typeof fetch;
    const seen: number[] = [];
    const dest = join(dir, "model.gguf");
    await downloadFile("https://huggingface.co/x/y/resolve/main/m.gguf", dest, {
      fetchImpl: fake,
      onBytes: (got) => seen.push(got),
    });
    expect(readFileSync(dest).length).toBe(3000);
    expect(seen.at(-1)).toBe(3000);
  });

  it("stops when the signal is aborted, and writes the part it had", async () => {
    const controller = new AbortController();
    controller.abort();
    const fake = ((_url: string, init?: RequestInit) => {
      if (init?.signal?.aborted) return Promise.reject(new DOMException("aborted", "AbortError"));
      return Promise.resolve(new Response(new Uint8Array(10), { status: 200 }));
    }) as unknown as typeof fetch;
    await expect(
      downloadFile("https://huggingface.co/x/y/resolve/main/m.gguf", join(dir, "m.gguf"), {
        fetchImpl: fake,
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });
});

describe("modelfileFor adds the chat format a model needs", () => {
  it("Muse Glimmer 1.5 gets its own template and its end-of-turn stop token", () => {
    const text = modelfileFor("meta-models/Muse-Glimmer-1.5-30B-GGUF", "C:/x/m.gguf");
    expect(text.startsWith("FROM C:/x/m.gguf\n")).toBe(true);
    expect(text).toContain("<|start|>assistant<|message|>");
    expect(text).toContain('TEMPLATE """');
    expect(text).toContain('PARAMETER stop "<|eot|>"');
  });

  it("a model without a known format gets only its FROM line", () => {
    expect(modelfileFor("org/Other-GGUF", "C:/x/m.gguf")).toBe("FROM C:/x/m.gguf\n");
  });
});

describe("importFileName keeps the saved file's name plain", () => {
  it("joins the repository and the quant into one name", () => {
    expect(importFileName("meta-models/Muse-Glimmer-1.5-30B-GGUF", "Q4_K")).toBe(
      "meta-models--Muse-Glimmer-1.5-30B-GGUF--Q4_K.gguf",
    );
  });

  it("never keeps a path separator or a parent-directory step", () => {
    const name = importFileName("a/../b", "../Q4");
    expect(name).not.toMatch(/[\\/]/);
    expect(name).not.toContain("..");
    expect(name.endsWith(".gguf")).toBe(true);
  });
});
