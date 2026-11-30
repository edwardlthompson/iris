import { describe, expect, it } from "vitest";
import { levelOf, makeLowPass, toPcm16 } from "../www/voice-desktop.js";

function sample16(bytes: Uint8Array, i: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getInt16(i * 2, true);
}

describe("toPcm16", () => {
  it("keeps the sample count at the same rate", () => {
    const out = toPcm16(new Float32Array(1600), 16000);
    expect(out.length).toBe(1600 * 2);
  });

  it("downsamples 48 kHz to 16 kHz by one third", () => {
    const out = toPcm16(new Float32Array(4800), 48000);
    expect(out.length).toBe(1600 * 2);
  });

  it("writes full-scale and silent samples as 16-bit values", () => {
    const out = toPcm16(Float32Array.from([1, -1, 0]), 16000);
    expect(sample16(out, 0)).toBe(32767);
    expect(sample16(out, 1)).toBe(-32768);
    expect(sample16(out, 2)).toBe(0);
  });

  it("clamps values outside -1..1", () => {
    const out = toPcm16(Float32Array.from([3, -3]), 16000);
    expect(sample16(out, 0)).toBe(32767);
    expect(sample16(out, 1)).toBe(-32768);
  });

  it("returns nothing for an empty block", () => {
    expect(toPcm16(new Float32Array(0), 48000).length).toBe(0);
  });
});

describe("levelOf", () => {
  it("is zero for silence", () => {
    expect(levelOf(new Float32Array(256))).toBe(0);
  });

  it("rises with loudness and is capped at one", () => {
    const quiet = levelOf(Float32Array.from({ length: 256 }, () => 0.01));
    const loud = levelOf(Float32Array.from({ length: 256 }, () => 0.5));
    expect(loud).toBeGreaterThan(quiet);
    expect(loud).toBeLessThanOrEqual(1);
    expect(levelOf(Float32Array.from({ length: 256 }, () => 1))).toBe(1);
  });
});

describe("makeLowPass", () => {
  it("passes a steady level through almost unchanged once it settles", () => {
    const filter = makeLowPass(48000);
    const out = filter(Float32Array.from({ length: 4800 }, () => 0.5));
    expect(out[4799]).toBeGreaterThan(0.48);
    expect(out[4799]).toBeLessThan(0.52);
  });

  it("removes a tone far above the speech band", () => {
    const filter = makeLowPass(48000);
    // Alternating samples: a 24 kHz tone, above the 7.2 kHz cutoff.
    const out = filter(Float32Array.from({ length: 4800 }, (_, i) => (i % 2 ? -1 : 1)));
    const tail = out.slice(4000);
    const peak = Math.max(...tail.map((v) => Math.abs(v)));
    expect(peak).toBeLessThan(0.1);
  });

  it("keeps its state across chunks", () => {
    const whole = makeLowPass(48000)(Float32Array.from({ length: 200 }, (_, i) => Math.sin(i / 5)));
    const filter = makeLowPass(48000);
    const input = Float32Array.from({ length: 200 }, (_, i) => Math.sin(i / 5));
    const first = filter(input.slice(0, 100));
    const second = filter(input.slice(100));
    const joined = new Float32Array([...first, ...second]);
    expect(joined[199]).toBeCloseTo(whole[199], 6);
  });
});
