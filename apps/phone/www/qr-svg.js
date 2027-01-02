/**
 * Zero-dependency ISO/IEC 18004 QR Code SVG generator (Byte mode, ECC Level L, Versions 1–10).
 * Supports up to 271 UTF-8 bytes — plenty for `iris://pair?host=wss://...&invite=...` deep links.
 */

// [version, totalDataCodewords, ecPerBlock, numBlocksGroup1, dataPerBlockG1, numBlocksGroup2, dataPerBlockG2, alignCoords]
const VERSION_SPEC_L = [
  null,
  [1, 19, 7, 1, 19, 0, 0, []],
  [2, 34, 10, 1, 34, 0, 0, [6, 18]],
  [3, 55, 15, 1, 55, 0, 0, [6, 22]],
  [4, 80, 20, 1, 80, 0, 0, [6, 26]],
  [5, 108, 26, 1, 108, 0, 0, [6, 30]],
  [6, 136, 18, 2, 68, 0, 0, [6, 34]],
  [7, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
  [8, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
  [9, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
  [10, 274, 18, 2, 68, 2, 69, [6, 28, 50]],
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const rem = new Uint8Array(ecLen);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j += 1) rem[j] ^= gfMul(gen[j + 1], factor);
  }
  return rem;
}

function pickVersion(byteLen) {
  for (let v = 1; v < VERSION_SPEC_L.length; v += 1) {
    const spec = VERSION_SPEC_L[v];
    const countBits = v <= 9 ? 8 : 16;
    const capBytes = Math.floor((spec[1] * 8 - 4 - countBits) / 8);
    if (byteLen <= capBytes) return spec;
  }
  throw new Error(`QR payload too long (${byteLen} bytes, max 271).`);
}

function buildCodewords(bytes, spec) {
  const [ver, totalData, ecLen, b1, d1, b2, d2] = spec;
  const countBits = ver <= 9 ? 8 : 16;
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // byte mode
  pushBits(bytes.length, countBits);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j += 1) v = (v << 1) | bits[i + j];
    data.push(v);
  }
  const pads = [0xec, 0x11];
  for (let p = 0; data.length < totalData; p ^= 1) data.push(pads[p]);

  const blocks = [];
  const ecs = [];
  let off = 0;
  for (let i = 0; i < b1; i += 1) {
    const slice = data.slice(off, off + d1);
    off += d1;
    blocks.push(slice);
    ecs.push(rsEncode(slice, ecLen));
  }
  for (let i = 0; i < b2; i += 1) {
    const slice = data.slice(off, off + d2);
    off += d2;
    blocks.push(slice);
    ecs.push(rsEncode(slice, ecLen));
  }
  const out = [];
  const maxBlock = Math.max(d1, d2);
  for (let i = 0; i < maxBlock; i += 1) {
    for (const bl of blocks) if (i < bl.length) out.push(bl[i]);
  }
  for (let i = 0; i < ecLen; i += 1) {
    for (const ec of ecs) out.push(ec[i]);
  }
  return out;
}

function bchRemainder(val, poly, width) {
  let r = val << width;
  const polyBits = 32 - Math.clz32(poly);
  for (let i = 32 - Math.clz32(r); i >= polyBits; i -= 1) {
    if (r & (1 << (i - 1))) r ^= poly << (i - polyBits);
  }
  return r;
}

/** Build the boolean module matrix (`true` = dark) for `text` using mask 0 and ECC Level L. */
export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  const spec = pickVersion(bytes.length);
  const ver = spec[0];
  const align = spec[7];
  const size = ver * 4 + 17;
  const grid = Array.from({ length: size }, () => new Uint8Array(size));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setFixed = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r][c] = dark ? 1 : 0;
    reserved[r][c] = 1;
  };
  const placeFinder = (tr, tc) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setFixed(tr + r, tc + c, inside && (border || center));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }
  setFixed(size - 8, 8, true); // dark module

  for (const ar of align) {
    for (const ac of align) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6))
        continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          setFixed(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info cells.
  for (let i = 0; i <= 8; i += 1) {
    reserved[8][i] = 1;
    reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = 1;
    reserved[size - 1 - i][8] = 1;
  }
  // Version info for v >= 7.
  if (ver >= 7) {
    const vBits = (ver << 12) | bchRemainder(ver, 0x1f25, 12);
    for (let i = 0; i < 18; i += 1) {
      const bit = Boolean((vBits >>> i) & 1);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFixed(a, b, bit);
      setFixed(b, a, bit);
    }
  }

  // Place data + ECC bits in zigzag columns with mask 0 ((r + c) % 2 === 0).
  const codewords = buildCodewords(bytes, spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (reserved[r][c]) continue;
        const bit =
          bitIdx < totalBits ? Boolean((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) : false;
        bitIdx += 1;
        grid[r][c] = bit !== ((r + c) % 2 === 0) ? 1 : 0;
      }
    }
    upward = !upward;
  }

  // Format info for ECC Level L (01) + mask 0 (000) masked with 0x5412 -> 0x77c4.
  const fmtData = (0b01 << 3) | 0b000;
  const fmt = ((fmtData << 10) | bchRemainder(fmtData, 0x537, 10)) ^ 0x5412;
  for (let i = 0; i <= 5; i += 1) grid[8][i] = (fmt >>> (14 - i)) & 1;
  grid[8][7] = (fmt >>> 8) & 1;
  grid[8][8] = (fmt >>> 7) & 1;
  grid[7][8] = (fmt >>> 6) & 1;
  for (let i = 0; i <= 5; i += 1) grid[5 - i][8] = (fmt >>> i) & 1;
  for (let i = 0; i < 8; i += 1) grid[size - 1 - i][8] = (fmt >>> (14 - i)) & 1;
  for (let i = 0; i < 7; i += 1) grid[8][size - 7 + i] = (fmt >>> (6 - i)) & 1;

  return grid;
}

/** Render a crisp scannable inline SVG QR code with white quiet zone (high contrast for all themes). */
export function qrSvg(text, { sizePx = 196, quiet = 3, label = "Pairing QR code" } = {}) {
  const matrix = encodeQrMatrix(text);
  const n = matrix.length;
  const dim = n + quiet * 2;
  let path = "";
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r][c]) path += `M${c + quiet},${r + quiet}h1v1h-1z`;
    }
  }
  const safeLabel = String(label).replace(/[<>&"']/g, "");
  return (
    `<svg class="qrSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" ` +
    `width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="${safeLabel}">` +
    `<rect width="${dim}" height="${dim}" fill="#ffffff"/>` +
    `<path d="${path}" fill="#000000"/>` +
    `</svg>`
  );
}
