package com.edwardlthompson.iris;

/**
 * The Salsa20 core, HSalsa20 (the subkey step of XSalsa20) and the keystream blocks. Pure Java: minSdk 24 has no
 * ChaCha20-Poly1305 or XSalsa20 provider, and the control channel must not depend on a native library.
 */
final class Salsa20 {
  private Salsa20() {}

  /** HSalsa20: the 32-byte subkey for XSalsa20, from a 32-byte key and the first 16 bytes of a 24-byte nonce. */
  static byte[] hsalsa20(byte[] key, byte[] nonce16) {
    int[] x = new int[16];
    setConstants(x);
    for (int i = 0; i < 4; i++) {
      x[1 + i] = le32(key, 4 * i);
      x[11 + i] = le32(key, 16 + 4 * i);
      x[6 + i] = le32(nonce16, 4 * i);
    }
    rounds(x);
    return toBytes(new int[] {x[0], x[5], x[10], x[15], x[6], x[7], x[8], x[9]});
  }

  /** One 64-byte keystream block: Salsa20 under a 32-byte key, an 8-byte nonce and a 64-bit block counter. */
  static byte[] block(byte[] key, byte[] nonce8, long counter) {
    int[] in = new int[16];
    setConstants(in);
    for (int i = 0; i < 4; i++) {
      in[1 + i] = le32(key, 4 * i);
      in[11 + i] = le32(key, 16 + 4 * i);
    }
    in[6] = le32(nonce8, 0);
    in[7] = le32(nonce8, 4);
    in[8] = (int) counter;
    in[9] = (int) (counter >>> 32);
    int[] x = in.clone();
    rounds(x);
    for (int i = 0; i < 16; i++) {
      x[i] += in[i];
    }
    return toBytes(x);
  }

  private static void setConstants(int[] x) {
    x[0] = 0x61707865;
    x[5] = 0x3320646e;
    x[10] = 0x79622d32;
    x[15] = 0x6b206574;
  }

  /** Twenty rounds: ten pairs of a column round and a row round. */
  private static void rounds(int[] x) {
    for (int i = 0; i < 10; i++) {
      quarter(x, 0, 4, 8, 12);
      quarter(x, 5, 9, 13, 1);
      quarter(x, 10, 14, 2, 6);
      quarter(x, 15, 3, 7, 11);
      quarter(x, 0, 1, 2, 3);
      quarter(x, 5, 6, 7, 4);
      quarter(x, 10, 11, 8, 9);
      quarter(x, 15, 12, 13, 14);
    }
  }

  /** The Salsa20 quarter round, on the four word positions in the order the spec gives them. */
  private static void quarter(int[] x, int a, int b, int c, int d) {
    x[b] ^= Integer.rotateLeft(x[a] + x[d], 7);
    x[c] ^= Integer.rotateLeft(x[b] + x[a], 9);
    x[d] ^= Integer.rotateLeft(x[c] + x[b], 13);
    x[a] ^= Integer.rotateLeft(x[d] + x[c], 18);
  }

  private static int le32(byte[] b, int off) {
    return (b[off] & 0xff) | ((b[off + 1] & 0xff) << 8) | ((b[off + 2] & 0xff) << 16) | ((b[off + 3] & 0xff) << 24);
  }

  private static byte[] toBytes(int[] words) {
    byte[] out = new byte[4 * words.length];
    for (int i = 0; i < words.length; i++) {
      out[4 * i] = (byte) words[i];
      out[4 * i + 1] = (byte) (words[i] >>> 8);
      out[4 * i + 2] = (byte) (words[i] >>> 16);
      out[4 * i + 3] = (byte) (words[i] >>> 24);
    }
    return out;
  }
}
