import { describe, expect, it } from "vitest";
import { encodeQrMatrix, qrSvg } from "../www/qr-svg.js";

describe("qr-svg zero-dependency QR generator (CB-01)", () => {
  it("generates valid square matrices with finder patterns and timing stripes", () => {
    const payload =
      "iris://pair?host=wss%3A%2F%2Fdemo.trycloudflare.com&invite=AbCdEfGh1234567890123456";
    const m = encodeQrMatrix(payload);
    const n = m.length;
    expect((n - 17) % 4).toBe(0);
    // Top-left 7x7 finder corners & center dark module
    expect(m[0]?.[0]).toBe(1);
    expect(m[0]?.[6]).toBe(1);
    expect(m[6]?.[0]).toBe(1);
    expect(m[3]?.[3]).toBe(1);
    expect(m[1]?.[1]).toBe(0);
    // Timing pattern alternating row 6 / col 6
    expect(m[6]?.[8]).toBe(1);
    expect(m[6]?.[9]).toBe(0);
    // Mandatory dark module
    expect(m[n - 8]?.[8]).toBe(1);
  });

  it("renders crisp white-backed SVG and rejects oversized payloads", () => {
    const svg = qrSvg("iris://pair?host=ws://127.0.0.1:7842&invite=token12345678901234");
    expect(svg).toContain("<svg");
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#000000"');
    expect(() => qrSvg("x".repeat(300))).toThrow(/too long/i);
  });
});
