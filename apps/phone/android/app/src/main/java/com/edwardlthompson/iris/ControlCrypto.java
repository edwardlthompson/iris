package com.edwardlthompson.iris;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * The phone's half of the control channel: the proof it answers a challenge with, the session key that seals the rest,
 * and the open for each sealed frame. The bytes match packages/relay-core (test/vectors.json), which ControlCryptoTest
 * checks.
 */
final class ControlCrypto {
  static final int NONCE_LEN = 24;
  static final int TAG_LEN = 16;
  private static final byte[] AUTH_LABEL = "iris-auth|".getBytes(StandardCharsets.US_ASCII);
  private static final byte[] CONTROL_INFO = "iris-control|v1".getBytes(StandardCharsets.US_ASCII);
  private static final char[] DIGITS = "0123456789abcdef".toCharArray();

  private ControlCrypto() {}

  /** HMAC-SHA256 keyed with the token over "iris-auth|" and the nonce's hex text, as lowercase hex. */
  static String proofFor(String token, String nonceHex) throws GeneralSecurityException {
    byte[] msg = concat(AUTH_LABEL, requireNonce(nonceHex).getBytes(StandardCharsets.US_ASCII));
    return hex(hmac(token.getBytes(StandardCharsets.UTF_8), msg));
  }

  /** HKDF-SHA256 (RFC 5869): the nonce as salt, the token as the key material, "iris-control|v1" as info. 32 bytes. */
  static byte[] sessionKey(String token, String nonceHex) throws GeneralSecurityException {
    byte[] prk = hmac(unhex(requireNonce(nonceHex)), token.getBytes(StandardCharsets.UTF_8));
    return hmac(prk, concat(CONTROL_INFO, new byte[] {1}));
  }

  /** Opens nonce(24) || tag(16) || ciphertext. Throws GeneralSecurityException when the frame does not authenticate. */
  static String open(byte[] key, byte[] sealed) throws GeneralSecurityException {
    if (sealed.length < NONCE_LEN + TAG_LEN) {
      throw new GeneralSecurityException("sealed frame too short");
    }
    byte[] nonce = Arrays.copyOfRange(sealed, 0, NONCE_LEN);
    byte[] tag = Arrays.copyOfRange(sealed, NONCE_LEN, NONCE_LEN + TAG_LEN);
    byte[] ciphertext = Arrays.copyOfRange(sealed, NONCE_LEN + TAG_LEN, sealed.length);
    return new String(XSalsa20Poly1305.open(key, nonce, tag, ciphertext), StandardCharsets.UTF_8);
  }

  /** Seals plaintext as nonce(24) || tag(16) || ciphertext under the session key. */
  static byte[] seal(byte[] key, String plaintext) throws GeneralSecurityException {
    byte[] nonce = new byte[NONCE_LEN];
    new SecureRandom().nextBytes(nonce);
    byte[] body = XSalsa20Poly1305.seal(key, nonce, plaintext.getBytes(StandardCharsets.UTF_8));
    byte[] out = new byte[NONCE_LEN + body.length];
    System.arraycopy(nonce, 0, out, 0, NONCE_LEN);
    System.arraycopy(body, 0, out, NONCE_LEN, body.length);
    return out;
  }

  static byte[] unhex(String hex) {
    byte[] out = new byte[hex.length() / 2];
    for (int i = 0; i < out.length; i++) {
      out[i] = (byte) Integer.parseInt(hex.substring(2 * i, 2 * i + 2), 16);
    }
    return out;
  }

  static String hex(byte[] bytes) {
    char[] out = new char[bytes.length * 2];
    for (int i = 0; i < bytes.length; i++) {
      out[2 * i] = DIGITS[(bytes[i] >>> 4) & 0x0f];
      out[2 * i + 1] = DIGITS[bytes[i] & 0x0f];
    }
    return new String(out);
  }

  private static String requireNonce(String nonceHex) {
    if (nonceHex == null || !nonceHex.matches("[0-9a-f]{32}")) {
      throw new IllegalArgumentException("nonce must be 32 lowercase hex digits");
    }
    return nonceHex;
  }

  private static byte[] hmac(byte[] key, byte[] msg) throws GeneralSecurityException {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(msg);
  }

  private static byte[] concat(byte[] a, byte[] b) {
    byte[] out = Arrays.copyOf(a, a.length + b.length);
    System.arraycopy(b, 0, out, a.length, b.length);
    return out;
  }
}
