/**
 * Reads the metadata header of a GGUF model file: architecture, tokenizer and vocabulary count (decision PK-3). Only the
 * first 64 MiB are read, which holds the header of every model Iris runs. A speculative draft has to share its target's
 * tokenizer, so these facts decide whether a draft can be used at all.
 */
import { closeSync, openSync, readSync, statSync } from "node:fs";

export const HEADER_CAP_BYTES = 64 * 1024 * 1024;

const STRING = 8;
const ARRAY = 9;
const SCALAR_BYTES = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
const KEYS_OF_INTEREST = /context_length|embedding_length|vocab_size|block_count|expert_count/;

function readScalar(buf, off, type) {
  switch (type) {
    case 0:
      return buf.readUInt8(off);
    case 1:
      return buf.readInt8(off);
    case 2:
      return buf.readUInt16LE(off);
    case 3:
      return buf.readInt16LE(off);
    case 4:
      return buf.readUInt32LE(off);
    case 5:
      return buf.readInt32LE(off);
    case 6:
      return buf.readFloatLE(off);
    case 7:
      return buf.readUInt8(off) !== 0;
    case 10:
      return Number(buf.readBigUInt64LE(off));
    case 11:
      return Number(buf.readBigInt64LE(off));
    case 12:
      return buf.readDoubleLE(off);
    default:
      throw new Error(`unknown GGUF value type ${type}`);
  }
}

/** Parses the header from a buffer that starts at the file's first byte. Throws for a non-GGUF or a cut-short header. */
export function parseGgufHeader(buf) {
  if (buf.length < 24 || buf.toString("ascii", 0, 4) !== "GGUF") throw new Error("not a GGUF file");
  let off = 4;
  const need = (n) => {
    if (off + n > buf.length) throw new Error("GGUF header ends early, or it is larger than the bytes read");
  };
  const u32 = () => {
    need(4);
    const v = buf.readUInt32LE(off);
    off += 4;
    return v;
  };
  const u64 = () => {
    need(8);
    const v = Number(buf.readBigUInt64LE(off));
    off += 8;
    return v;
  };
  const str = () => {
    const n = u64();
    need(n);
    const s = buf.toString("utf8", off, off + n);
    off += n;
    return s;
  };
  const array = () => {
    const elem = u32();
    const count = u64();
    if (elem === STRING) {
      for (let i = 0; i < count; i++) {
        const n = u64();
        need(n);
        off += n;
      }
    } else {
      const size = SCALAR_BYTES[elem];
      if (size === undefined) throw new Error(`unsupported GGUF array element type ${elem}`);
      need(size * count);
      off += size * count;
    }
    return { array: count };
  };

  const version = u32();
  const tensorCount = u64();
  const kvCount = u64();
  const kv = new Map();
  for (let i = 0; i < kvCount; i++) {
    const key = str();
    const type = u32();
    let value;
    if (type === STRING) value = str();
    else if (type === ARRAY) value = array();
    else {
      const size = SCALAR_BYTES[type];
      if (size === undefined) throw new Error(`unknown GGUF value type ${type}`);
      need(size);
      value = readScalar(buf, off, type);
      off += size;
    }
    kv.set(key, value);
  }
  return {
    version,
    tensorCount,
    kvCount,
    architecture: kv.get("general.architecture") ?? null,
    name: kv.get("general.name") ?? null,
    tokenizerModel: kv.get("tokenizer.ggml.model") ?? null,
    tokenizerPre: kv.get("tokenizer.ggml.pre") ?? null,
    vocabCount: kv.get("tokenizer.ggml.tokens")?.array ?? null,
    keysOfInterest: [...kv].filter(([k]) => KEYS_OF_INTEREST.test(k)).map(([key, value]) => ({ key, value })),
  };
}

/** Reads the header of a file on disk. The file's full size is reported as `bytes`. */
export function readGgufHeader(file) {
  const bytes = statSync(file).size;
  const want = Math.min(bytes, HEADER_CAP_BYTES);
  const buf = Buffer.alloc(want);
  const fd = openSync(file, "r");
  let filled = 0;
  try {
    while (filled < want) {
      const got = readSync(fd, buf, filled, want - filled, filled);
      if (got === 0) break;
      filled += got;
    }
  } finally {
    closeSync(fd);
  }
  return { bytes, ...parseGgufHeader(buf.subarray(0, filled)) };
}
