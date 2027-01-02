import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseGgufHeader, readGgufHeader } from "./gguf-header.mjs";

const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};
const str = (s) => Buffer.concat([u64(Buffer.byteLength(s)), Buffer.from(s, "utf8")]);
const kvStr = (k, v) => Buffer.concat([str(k), u32(8), str(v)]);
const kvU32 = (k, v) => Buffer.concat([str(k), u32(4), u32(v)]);
const kvStrArray = (k, items) =>
  Buffer.concat([str(k), u32(9), u32(8), u64(items.length), ...items.map((s) => str(s))]);
const gguf = (kvs, version = 3) =>
  Buffer.concat([Buffer.from("GGUF", "ascii"), u32(version), u64(0), u64(kvs.length), ...kvs]);

test("reads architecture, tokenizer, vocabulary count and the keys of interest", () => {
  const h = parseGgufHeader(
    gguf([
      kvStr("general.architecture", "muse-glimmer"),
      kvStr("general.name", "Test model"),
      kvStr("tokenizer.ggml.model", "gpt2"),
      kvStr("tokenizer.ggml.pre", "llama4"),
      kvStrArray("tokenizer.ggml.tokens", ["a", "bb", "ccc"]),
      kvU32("muse-glimmer.block_count", 52),
    ]),
  );
  assert.equal(h.version, 3);
  assert.equal(h.architecture, "muse-glimmer");
  assert.equal(h.name, "Test model");
  assert.equal(h.tokenizerModel, "gpt2");
  assert.equal(h.tokenizerPre, "llama4");
  assert.equal(h.vocabCount, 3);
  assert.deepEqual(h.keysOfInterest, [{ key: "muse-glimmer.block_count", value: 52 }]);
});

test("reports null for facts the header does not carry", () => {
  const h = parseGgufHeader(gguf([kvU32("x.flag", 1)], 2));
  assert.equal(h.version, 2);
  assert.equal(h.architecture, null);
  assert.equal(h.vocabCount, null);
});

test("rejects a file that is not GGUF", () => {
  assert.throws(() => parseGgufHeader(Buffer.alloc(64, 0x41)), /not a GGUF file/);
});

test("rejects a header that ends early", () => {
  const full = gguf([kvStrArray("tokenizer.ggml.tokens", ["alpha", "beta"])]);
  assert.throws(() => parseGgufHeader(full.subarray(0, full.length - 3)), /ends early/);
});

test("reads a file on disk and reports its full size", () => {
  const dir = mkdtempSync(join(tmpdir(), "gguf-"));
  try {
    const file = join(dir, "tiny.gguf");
    const buf = gguf([kvStr("general.architecture", "qwen3"), kvStrArray("tokenizer.ggml.tokens", ["x"])]);
    writeFileSync(file, buf);
    const h = readGgufHeader(file);
    assert.equal(h.bytes, buf.length);
    assert.equal(h.architecture, "qwen3");
    assert.equal(h.vocabCount, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
