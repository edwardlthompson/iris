package com.edwardlthompson.iris;

import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Arrays;

/**
 * NaCl's secretbox, open side: XSalsa20 for the keystream and Poly1305 for the tag. The first 32 keystream bytes are
 * the Poly1305 key, and the message is XORed with the keystream from byte 32 on, as in libsodium and @noble/ciphers.
 */
final class XSalsa20Poly1305 {
  private static final int STREAM_SKIP = 32;

  private XSalsa20Poly1305() {}

  /**
   * Encrypts plaintext under the key and nonce. Returns tag(16) || ciphertext, matching @noble/ciphers and the host.
   */
  static byte[] seal(byte[] key, byte[] nonce, byte[] plaintext) throws GeneralSecurityException {
    byte[] subkey = Salsa20.hsalsa20(key, Arrays.copyOfRange(nonce, 0, 16));
    byte[] nonce8 = Arrays.copyOfRange(nonce, 16, 24);
    byte[] first = Salsa20.block(subkey, nonce8, 0);
    byte[] polyKey = Arrays.copyOfRange(first, 0, 32);
    byte[] ciphertext = new byte[plaintext.length];
    byte[] block = first;
    long current = 0;
    for (int i = 0; i < plaintext.length; i++) {
      long pos = STREAM_SKIP + i;
      long index = pos / 64;
      if (index != current) {
        block = Salsa20.block(subkey, nonce8, index);
        current = index;
      }
      ciphertext[i] = (byte) (plaintext[i] ^ block[(int) (pos % 64)]);
    }
    byte[] tag = Poly1305.mac(polyKey, ciphertext);
    byte[] out = new byte[16 + ciphertext.length];
    System.arraycopy(tag, 0, out, 0, 16);
    System.arraycopy(ciphertext, 0, out, 16, ciphertext.length);
    return out;
  }

  /** Checks the tag over the ciphertext, then decrypts. Throws GeneralSecurityException when the tag does not match. */
  static byte[] open(byte[] key, byte[] nonce, byte[] tag, byte[] ciphertext) throws GeneralSecurityException {
    byte[] subkey = Salsa20.hsalsa20(key, Arrays.copyOfRange(nonce, 0, 16));
    byte[] nonce8 = Arrays.copyOfRange(nonce, 16, 24);
    byte[] first = Salsa20.block(subkey, nonce8, 0);
    byte[] polyKey = Arrays.copyOfRange(first, 0, 32);
    if (!MessageDigest.isEqual(Poly1305.mac(polyKey, ciphertext), tag)) {
      throw new GeneralSecurityException("tag does not match");
    }
    byte[] plain = new byte[ciphertext.length];
    byte[] block = first;
    long current = 0;
    for (int i = 0; i < ciphertext.length; i++) {
      long pos = STREAM_SKIP + i;
      long index = pos / 64;
      if (index != current) {
        block = Salsa20.block(subkey, nonce8, index);
        current = index;
      }
      plain[i] = (byte) (ciphertext[i] ^ block[(int) (pos % 64)]);
    }
    return plain;
  }
}
