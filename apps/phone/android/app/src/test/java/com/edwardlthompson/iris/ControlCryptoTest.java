package com.edwardlthompson.iris;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/**
 * The phone's control crypto, checked against the vectors the host and the web phone also check
 * (packages/relay-core/test/vectors.json). Gradle runs this on the JVM with the module folder as the working directory.
 */
public class ControlCryptoTest {
  private static final File VECTORS = new File("../../../../packages/relay-core/test/vectors.json");

  @Test
  public void poly1305MatchesTheRfc7539Vector() {
    byte[] key = ControlCrypto.unhex("85d6be7857556d337f4452fe42d506a80103808afb0db2fd4abff6af4149f51b");
    byte[] message = "Cryptographic Forum Research Group".getBytes(StandardCharsets.US_ASCII);
    assertArrayEquals(ControlCrypto.unhex("a8061dc1305136c6c22b8baf0c0127a9"), Poly1305.mac(key, message));
  }

  @Test
  public void everyVectorReproducesTheProofKeyAndPlaintext() throws Exception {
    List<Map<String, String>> cases = loadCases(VECTORS);
    assertEquals(4, cases.size());
    for (Map<String, String> c : cases) {
      String name = c.get("name");
      assertEquals(name, c.get("proofHex"), ControlCrypto.proofFor(c.get("token"), c.get("nonceHex")));
      byte[] key = ControlCrypto.sessionKey(c.get("token"), c.get("nonceHex"));
      assertEquals(name, c.get("sessionKeyHex"), ControlCrypto.hex(key));
      assertEquals(name, c.get("plaintext"), ControlCrypto.open(key, ControlCrypto.unhex(c.get("sealedHex"))));
    }
  }

  @Test
  public void refusesAFrameWhoseCiphertextWasChanged() throws Exception {
    Map<String, String> c = loadCases(VECTORS).get(0);
    byte[] key = ControlCrypto.sessionKey(c.get("token"), c.get("nonceHex"));
    byte[] sealed = ControlCrypto.unhex(c.get("sealedHex"));
    sealed[sealed.length - 1] ^= 0x01;
    assertRefused(key, sealed);
  }

  @Test
  public void refusesAFrameWhoseTagWasChanged() throws Exception {
    Map<String, String> c = loadCases(VECTORS).get(0);
    byte[] key = ControlCrypto.sessionKey(c.get("token"), c.get("nonceHex"));
    byte[] sealed = ControlCrypto.unhex(c.get("sealedHex"));
    sealed[ControlCrypto.NONCE_LEN] ^= 0x01;
    assertRefused(key, sealed);
  }

  @Test
  public void refusesAFrameUnderAnotherKey() throws Exception {
    Map<String, String> c = loadCases(VECTORS).get(0);
    byte[] key = ControlCrypto.sessionKey(c.get("token"), c.get("nonceHex"));
    byte[] other = Arrays.copyOf(key, key.length);
    other[0] ^= 0x01;
    assertRefused(other, ControlCrypto.unhex(c.get("sealedHex")));
  }

  @Test
  public void refusesAFrameTooShortToHoldANonceAndTag() throws Exception {
    Map<String, String> c = loadCases(VECTORS).get(0);
    byte[] key = ControlCrypto.sessionKey(c.get("token"), c.get("nonceHex"));
    assertRefused(key, Arrays.copyOf(ControlCrypto.unhex(c.get("sealedHex")), ControlCrypto.NONCE_LEN + 15));
  }

  @Test(expected = IllegalArgumentException.class)
  public void refusesANonceThatIsNotThirtyTwoHexDigits() throws Exception {
    ControlCrypto.sessionKey("0123456789abcdef", "not-a-nonce");
  }

  @Test
  public void sealsAndOpensAControlMessage() throws Exception {
    Map<String, String> c = loadCases(VECTORS).get(0);
    byte[] key = ControlCrypto.sessionKey(c.get("token"), c.get("nonceHex"));
    byte[] sealed = ControlCrypto.seal(key, "{\"type\":\"approval\",\"decision\":\"Allow\"}");
    assertEquals("{\"type\":\"approval\",\"decision\":\"Allow\"}", ControlCrypto.open(key, sealed));
  }

  private static void assertRefused(byte[] key, byte[] sealed) {
    try {
      ControlCrypto.open(key, sealed);
      fail("a frame that does not authenticate must be refused");
    } catch (GeneralSecurityException expected) {
      // expected: the tag does not match
    }
  }

  /** The cases in vectors.json. A small JSON reader, because JVM unit tests do not have org.json. */
  @SuppressWarnings("unchecked")
  static List<Map<String, String>> loadCases(File file) throws Exception {
    String text = new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8);
    Map<String, Object> root = (Map<String, Object>) new Json(text).value();
    List<Map<String, String>> cases = new ArrayList<>();
    for (Object item : (List<Object>) root.get("cases")) {
      Map<String, String> c = new LinkedHashMap<>();
      for (Map.Entry<String, Object> e : ((Map<String, Object>) item).entrySet()) {
        c.put(e.getKey(), String.valueOf(e.getValue()));
      }
      cases.add(c);
    }
    return cases;
  }

  /** Reads one JSON value: objects, arrays, strings, numbers and literals, which is all vectors.json uses. */
  static final class Json {
    private final String s;
    private int i;

    Json(String s) {
      this.s = s;
    }

    Object value() {
      skipSpace();
      char c = s.charAt(i);
      if (c == '{') return object();
      if (c == '[') return array();
      if (c == '"') return string();
      if (s.startsWith("true", i)) {
        i += 4;
        return Boolean.TRUE;
      }
      if (s.startsWith("false", i)) {
        i += 5;
        return Boolean.FALSE;
      }
      if (s.startsWith("null", i)) {
        i += 4;
        return null;
      }
      int start = i;
      while (i < s.length() && "+-.eE0123456789".indexOf(s.charAt(i)) >= 0) i++;
      return s.substring(start, i);
    }

    private Map<String, Object> object() {
      Map<String, Object> out = new LinkedHashMap<>();
      i++;
      skipSpace();
      if (s.charAt(i) == '}') {
        i++;
        return out;
      }
      while (true) {
        skipSpace();
        String key = string();
        skipSpace();
        i++;
        out.put(key, value());
        skipSpace();
        if (s.charAt(i++) == '}') return out;
      }
    }

    private List<Object> array() {
      List<Object> out = new ArrayList<>();
      i++;
      skipSpace();
      if (s.charAt(i) == ']') {
        i++;
        return out;
      }
      while (true) {
        out.add(value());
        skipSpace();
        if (s.charAt(i++) == ']') return out;
      }
    }

    private String string() {
      StringBuilder b = new StringBuilder();
      i++;
      while (true) {
        char c = s.charAt(i++);
        if (c == '"') return b.toString();
        if (c != '\\') {
          b.append(c);
          continue;
        }
        char e = s.charAt(i++);
        switch (e) {
          case 'n': b.append('\n'); break;
          case 't': b.append('\t'); break;
          case 'r': b.append('\r'); break;
          case 'b': b.append('\b'); break;
          case 'f': b.append('\f'); break;
          case 'u':
            b.append((char) Integer.parseInt(s.substring(i, i + 4), 16));
            i += 4;
            break;
          default: b.append(e);
        }
      }
    }

    private void skipSpace() {
      while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++;
    }
  }
}
