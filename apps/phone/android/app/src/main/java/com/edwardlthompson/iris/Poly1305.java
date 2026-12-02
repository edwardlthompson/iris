package com.edwardlthompson.iris;

import java.util.Arrays;

/**
 * Poly1305 (RFC 7539) in five 26-bit limbs. Every step is an add, a multiply or a mask on fixed-width values, with no
 * branch or table lookup that depends on the key or the data.
 */
final class Poly1305 {
  private static final long MASK26 = 0x3ffffffL;
  private static final long MASK32 = 0xffffffffL;

  private Poly1305() {}

  /** The 16-byte tag of a message under a 32-byte one-time key: r (clamped) followed by s. */
  static byte[] mac(byte[] key, byte[] message) {
    long r0 = le32(key, 0) & 0x3ffffffL;
    long r1 = (le32(key, 3) >>> 2) & 0x3ffff03L;
    long r2 = (le32(key, 6) >>> 4) & 0x3ffc0ffL;
    long r3 = (le32(key, 9) >>> 6) & 0x3f03fffL;
    long r4 = (le32(key, 12) >>> 8) & 0x00fffffL;
    long s1 = r1 * 5;
    long s2 = r2 * 5;
    long s3 = r3 * 5;
    long s4 = r4 * 5;
    long h0 = 0;
    long h1 = 0;
    long h2 = 0;
    long h3 = 0;
    long h4 = 0;
    byte[] block = new byte[16];
    for (int off = 0; off < message.length; off += 16) {
      int n = Math.min(16, message.length - off);
      long hibit = 1L << 24;
      Arrays.fill(block, (byte) 0);
      System.arraycopy(message, off, block, 0, n);
      if (n < 16) {
        // The last partial block is padded with a single 1 bit, and carries no high bit.
        block[n] = 1;
        hibit = 0;
      }
      h0 += le32(block, 0) & MASK26;
      h1 += (le32(block, 3) >>> 2) & MASK26;
      h2 += (le32(block, 6) >>> 4) & MASK26;
      h3 += (le32(block, 9) >>> 6) & MASK26;
      h4 += (le32(block, 12) >>> 8) | hibit;
      long d0 = h0 * r0 + h1 * s4 + h2 * s3 + h3 * s2 + h4 * s1;
      long d1 = h0 * r1 + h1 * r0 + h2 * s4 + h3 * s3 + h4 * s2;
      long d2 = h0 * r2 + h1 * r1 + h2 * r0 + h3 * s4 + h4 * s3;
      long d3 = h0 * r3 + h1 * r2 + h2 * r1 + h3 * r0 + h4 * s4;
      long d4 = h0 * r4 + h1 * r3 + h2 * r2 + h3 * r1 + h4 * r0;
      long c = d0 >>> 26;
      h0 = d0 & MASK26;
      d1 += c;
      c = d1 >>> 26;
      h1 = d1 & MASK26;
      d2 += c;
      c = d2 >>> 26;
      h2 = d2 & MASK26;
      d3 += c;
      c = d3 >>> 26;
      h3 = d3 & MASK26;
      d4 += c;
      c = d4 >>> 26;
      h4 = d4 & MASK26;
      h0 += c * 5;
      c = h0 >>> 26;
      h0 &= MASK26;
      h1 += c;
    }
    // Carry fully, then take p = 2^130 - 5 off h when h >= p, with a mask rather than a branch.
    long c = h1 >>> 26;
    h1 &= MASK26;
    h2 += c;
    c = h2 >>> 26;
    h2 &= MASK26;
    h3 += c;
    c = h3 >>> 26;
    h3 &= MASK26;
    h4 += c;
    c = h4 >>> 26;
    h4 &= MASK26;
    h0 += c * 5;
    c = h0 >>> 26;
    h0 &= MASK26;
    h1 += c;
    long g0 = h0 + 5;
    c = g0 >>> 26;
    g0 &= MASK26;
    long g1 = h1 + c;
    c = g1 >>> 26;
    g1 &= MASK26;
    long g2 = h2 + c;
    c = g2 >>> 26;
    g2 &= MASK26;
    long g3 = h3 + c;
    c = g3 >>> 26;
    g3 &= MASK26;
    long g4 = h4 + c - (1L << 26);
    long mask = (g4 >>> 63) - 1;
    g0 &= mask;
    g1 &= mask;
    g2 &= mask;
    g3 &= mask;
    g4 &= mask;
    mask = ~mask;
    h0 = (h0 & mask) | g0;
    h1 = (h1 & mask) | g1;
    h2 = (h2 & mask) | g2;
    h3 = (h3 & mask) | g3;
    h4 = (h4 & mask) | g4;
    // h mod 2^128 as four 32-bit words, then add s.
    long w0 = (h0 | (h1 << 26)) & MASK32;
    long w1 = ((h1 >>> 6) | (h2 << 20)) & MASK32;
    long w2 = ((h2 >>> 12) | (h3 << 14)) & MASK32;
    long w3 = ((h3 >>> 18) | (h4 << 8)) & MASK32;
    long f = w0 + le32(key, 16);
    w0 = f & MASK32;
    f = w1 + le32(key, 20) + (f >>> 32);
    w1 = f & MASK32;
    f = w2 + le32(key, 24) + (f >>> 32);
    w2 = f & MASK32;
    f = w3 + le32(key, 28) + (f >>> 32);
    w3 = f & MASK32;
    byte[] tag = new byte[16];
    putLe32(tag, 0, w0);
    putLe32(tag, 4, w1);
    putLe32(tag, 8, w2);
    putLe32(tag, 12, w3);
    return tag;
  }

  private static long le32(byte[] b, int off) {
    return (b[off] & 0xffL) | ((b[off + 1] & 0xffL) << 8) | ((b[off + 2] & 0xffL) << 16) | ((b[off + 3] & 0xffL) << 24);
  }

  private static void putLe32(byte[] out, int off, long v) {
    out[off] = (byte) v;
    out[off + 1] = (byte) (v >>> 8);
    out[off + 2] = (byte) (v >>> 16);
    out[off + 3] = (byte) (v >>> 24);
  }
}
