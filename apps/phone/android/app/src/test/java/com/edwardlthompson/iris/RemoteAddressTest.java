package com.edwardlthompson.iris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/**
 * The sealed tunnel address, checked against the vectors the host and the web phone also check
 * (packages/relay-core/test/vectors.json). Gradle runs this on the JVM with the module folder as the working directory.
 */
public class RemoteAddressTest {
  private static final File VECTORS = new File("../../../../packages/relay-core/test/vectors.json");

  @Test
  public void keyAndGistFileNameMatchTheSharedVectors() throws Exception {
    for (Map<String, Object> v : addresses()) {
      String name = (String) v.get("name");
      assertEquals(name, v.get("addressKeyHex"), ControlCrypto.hex(RemoteAddress.addressKey((String) v.get("token"))));
      assertEquals(name, v.get("fileName"), RemoteAddress.fileName((String) v.get("token")));
    }
  }

  @Test
  public void opensTheUpAddressAndTheWithdrawalFromTheSharedVectors() throws Exception {
    Map<String, Object> up = vector("address-up");
    RemoteAddress.Address address = RemoteAddress.open((String) up.get("token"), sealedOf(up));
    assertEquals("wss://quiet-river-example.trycloudflare.com", address.url);
    assertEquals(1_790_000_000_000L, address.ts);

    Map<String, Object> withdrawn = vector("address-withdrawn");
    RemoteAddress.Address gone = RemoteAddress.open((String) withdrawn.get("token"), sealedOf(withdrawn));
    assertNull(gone.url);
    assertEquals(1_790_000_600_000L, gone.ts);
  }

  @Test
  public void refusesAnAddressUnderAnotherTokenAChangedByteAndAShortFrame() throws Exception {
    Map<String, Object> up = vector("address-up");
    byte[] sealed = sealedOf(up);
    assertNull(RemoteAddress.open("fedcba9876543210fedcba9876543210", sealed));
    byte[] changed = sealed.clone();
    changed[changed.length - 1] ^= 0x01;
    assertNull(RemoteAddress.open((String) up.get("token"), changed));
    assertNull(RemoteAddress.open((String) up.get("token"), new byte[] {1, 2, 3}));
  }

  @Test
  public void readsOnlyTheHostsOwnAddressShape() {
    assertEquals("wss://a.example/x", RemoteAddress.parse("{\"url\":\"wss://a.example/x\",\"ts\":5}").url);
    assertNull(RemoteAddress.parse("{\"url\":null,\"ts\":5}").url);
    assertNull(RemoteAddress.parse("{\"x\":1}"));
    assertNull(RemoteAddress.parse("{\"url\":7,\"ts\":1}"));
    assertNull(RemoteAddress.parse("{\"url\":\"wss://a.example\"}"));
    assertNull(RemoteAddress.parse("not json"));
    assertNull(RemoteAddress.parse("{\"url\":\"wss://a\\\"b\",\"ts\":1}"));
  }

  @Test
  public void delaysTheNextGistCheckFrom30SecondsToTwoMinutes() {
    assertEquals(30_000L, RemoteAddress.delayMs(0));
    assertEquals(60_000L, RemoteAddress.delayMs(1));
    assertEquals(120_000L, RemoteAddress.delayMs(2));
    assertEquals(120_000L, RemoteAddress.delayMs(9));
  }

  @Test
  public void keepsTheNewestAddressSeen() {
    assertTrue(RemoteAddress.isNewer(-1L, 0L));
    assertTrue(RemoteAddress.isNewer(100L, 100L));
    assertFalse(RemoteAddress.isNewer(100L, 99L));
  }

  @Test
  public void aNewTunnelGoesBetweenTheLanAndTheLoopbackRung() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "ws://127.0.0.1:7842");
    assertEquals(
        Arrays.asList("ws://10.0.0.7:7842", "wss://new.example/x", "ws://127.0.0.1:7842"),
        RemoteAddress.replaceTunnel(urls, "", "wss://new.example/x"));
  }

  @Test
  public void aNewTunnelReplacesTheOldOneInItsPlaceAndAWithdrawalRemovesIt() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "wss://old.example/x", "ws://127.0.0.1:7842");
    assertEquals(
        Arrays.asList("ws://10.0.0.7:7842", "wss://new.example/x", "ws://127.0.0.1:7842"),
        RemoteAddress.replaceTunnel(urls, "wss://old.example/x", "wss://new.example/x"));
    assertEquals(
        Arrays.asList("ws://10.0.0.7:7842", "ws://127.0.0.1:7842"),
        RemoteAddress.removeUrl(urls, "wss://old.example/x"));
  }

  @Test
  public void aTunnelAlreadyListedIsNotAddedTwice() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "wss://a.example/x");
    assertEquals(urls, RemoteAddress.replaceTunnel(urls, "wss://a.example/x", "wss://a.example/x"));
  }

  @Test
  public void aNewerAddressMovesTheTunnelAndAsksForAReconnect() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "ws://127.0.0.1:7842");
    RemoteAddress.Outcome out =
        RemoteAddress.apply(urls, -1L, "", new RemoteAddress.Result("ok", new RemoteAddress.Address("wss://new.example/x", 5L), "e1"));
    assertTrue(out.changed);
    assertEquals(Arrays.asList("ws://10.0.0.7:7842", "wss://new.example/x", "ws://127.0.0.1:7842"), out.urls);
    assertEquals(5L, out.ts);
    assertEquals("wss://new.example/x", out.url);
  }

  @Test
  public void anOlderAddressChangesNothing() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "wss://old.example/x", "ws://127.0.0.1:7842");
    RemoteAddress.Outcome out =
        RemoteAddress.apply(urls, 10L, "wss://old.example/x", new RemoteAddress.Result("ok", new RemoteAddress.Address("wss://new.example/x", 9L), ""));
    assertFalse(out.changed);
    assertEquals(urls, out.urls);
    assertEquals(10L, out.ts);
    assertEquals("wss://old.example/x", out.url);
  }

  @Test
  public void aWithdrawalRemovesTheTunnelAndKeepsTheNewestTimestamp() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "wss://old.example/x", "ws://127.0.0.1:7842");
    RemoteAddress.Outcome out =
        RemoteAddress.apply(urls, 5L, "wss://old.example/x", new RemoteAddress.Result("ok", new RemoteAddress.Address(null, 6L), ""));
    assertTrue(out.changed);
    assertEquals(Arrays.asList("ws://10.0.0.7:7842", "ws://127.0.0.1:7842"), out.urls);
    assertEquals(6L, out.ts);
    assertEquals("", out.url);
  }

  @Test
  public void anUnchangedOrMissingOrBrokenGistChangesNothing() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "wss://a.example/x", "ws://127.0.0.1:7842");
    for (String status : new String[] {"unchanged", "missing", "error"}) {
      RemoteAddress.Outcome out = RemoteAddress.apply(urls, 5L, "wss://a.example/x", new RemoteAddress.Result(status, null, ""));
      assertFalse(status, out.changed);
      assertEquals(status, 5L, out.ts);
      assertEquals(status, "wss://a.example/x", out.url);
    }
  }

  @Test
  public void anEqualTimestampWithTheSameTunnelLeavesTheRungsAlone() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "wss://a.example/x", "ws://127.0.0.1:7842");
    RemoteAddress.Outcome out =
        RemoteAddress.apply(urls, 5L, "wss://a.example/x", new RemoteAddress.Result("ok", new RemoteAddress.Address("wss://a.example/x", 5L), "e2"));
    assertFalse(out.changed);
    assertEquals(urls, out.urls);
  }

  @Test
  public void anAddressThatIsNotASecureTunnelIsRefused() {
    List<String> urls = Arrays.asList("ws://10.0.0.7:7842", "ws://127.0.0.1:7842");
    RemoteAddress.Outcome out =
        RemoteAddress.apply(urls, -1L, "", new RemoteAddress.Result("ok", new RemoteAddress.Address("ws://198.51.100.9:7842", 7L), ""));
    assertFalse(out.changed);
    assertEquals(-1L, out.ts);
  }

  private static Map<String, Object> vector(String name) throws Exception {
    for (Map<String, Object> v : addresses()) {
      if (name.equals(v.get("name"))) return v;
    }
    throw new IllegalArgumentException("no vector " + name);
  }

  private static byte[] sealedOf(Map<String, Object> v) {
    return Base64.getDecoder().decode((String) v.get("sealedBase64"));
  }

  /** The address cases in vectors.json, read with the same small JSON reader as ControlCryptoTest. */
  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> addresses() throws Exception {
    String text = new String(Files.readAllBytes(VECTORS.toPath()), StandardCharsets.UTF_8);
    Map<String, Object> root = (Map<String, Object>) new ControlCryptoTest.Json(text).value();
    List<Map<String, Object>> out = new ArrayList<>();
    for (Object item : (List<Object>) root.get("addresses")) out.add((Map<String, Object>) item);
    return out;
  }
}
