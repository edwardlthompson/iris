import { describe, expect, it } from "vitest";
import { ollamaPullStatus, pullStatusOf } from "../www/local-builds-model.js";

// Ollama pulls a Hugging Face build by its tag, and Hugging Face's Ollama manifest endpoint answers that question. 200
// means the tag pulls. A 400 gives the reason: the repo holds only multi-file (sharded) GGUF, the tag is not a quant
// scheme Ollama knows, or the repo has no such tag. Checked 2026-12-26: 60 of 104 AA local builds were not pullable.
describe("pullStatusOf reads Ollama's answer for a build's tag", () => {
  it("a 200 answer means Ollama pulls the build", () => {
    expect(pullStatusOf(200)).toBe("ollama");
  });

  it("a sharded repo is not pullable, whichever wording Hugging Face uses", () => {
    expect(
      pullStatusOf(
        400,
        '{"error":"This repository only contains sharded GGUF files. Ollama does not yet support pulling sharded GGUF"}',
      ),
    ).toBe("sharded");
    expect(
      pullStatusOf(
        400,
        '{"error":"This tag is a sharded GGUF. Ollama does not yet support pulling sharded GGUF via"}',
      ),
    ).toBe("sharded");
  });

  it("a quant Ollama does not know, or a tag the repo lacks, is no Ollama tag", () => {
    expect(
      pullStatusOf(
        400,
        '{"error":"The specified tag is not a valid quantization scheme. Please use another tag or \\"latest\\""}',
      ),
    ).toBe("no-tag");
    expect(
      pullStatusOf(
        400,
        '{"error":"The specified tag is not available in the repository. Please use another tag or \\"latest\\""}',
      ),
    ).toBe("no-tag");
  });

  it("any other answer is unknown, and an unknown build is never treated as pullable", () => {
    expect(pullStatusOf(500, "")).toBe("unknown");
    expect(pullStatusOf(404, "")).toBe("unknown");
    expect(pullStatusOf(401, "")).toBe("unknown");
    expect(pullStatusOf(400, '{"error":"something new"}')).toBe("unknown");
  });
});

describe("ollamaPullStatus asks the endpoint and reads the answer", () => {
  const fakeFetch =
    (status: number, body = "") =>
    async (url: string, init: { headers: Record<string, string> }) => {
      fakeFetch.calls.push({ url, accept: init.headers.Accept });
      return { status, text: async () => body };
    };
  fakeFetch.calls = [] as { url: string; accept: string }[];

  it("asks the manifest endpoint for the repo and tag, and returns ollama for a 200", async () => {
    fakeFetch.calls = [];
    const status = await ollamaPullStatus(
      "bartowski/Llama-3.2-3B-Instruct-GGUF",
      "IQ4_XS",
      fakeFetch(200),
    );
    expect(status).toBe("ollama");
    expect(fakeFetch.calls[0].url).toBe(
      "https://huggingface.co/v2/bartowski/Llama-3.2-3B-Instruct-GGUF/manifests/IQ4_XS",
    );
    expect(fakeFetch.calls[0].accept).toContain("manifest");
  });

  it("returns sharded for the sharded answer", async () => {
    const status = await ollamaPullStatus(
      "unsloth/DeepSeek-V4.1-Flash-1214-GGUF",
      "UD-Q4_K_XL",
      fakeFetch(400, '{"error":"This repository only contains sharded GGUF files."}'),
    );
    expect(status).toBe("sharded");
  });

  it("returns no-tag for the Muse Glimmer 1.5 answer", async () => {
    const status = await ollamaPullStatus(
      "meta-models/Muse-Glimmer-1.5-30B-GGUF",
      "Q4_K",
      fakeFetch(400, '{"error":"The specified tag is not a valid quantization scheme."}'),
    );
    expect(status).toBe("no-tag");
  });
});
