package com.edwardlthompson.iris;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONObject;

/**
 * The host's sealed tunnel address, read by the link service while the WebView is paused. The key and the gist file name
 * come from the device token exactly as packages/relay-core/src/address.ts derives them, and ControlCrypto opens the sealed
 * bytes. RemoteAddressTest checks them against the shared vectors in packages/relay-core/test/vectors.json.
 */
final class RemoteAddress {
  static final String ADDRESS_INFO = "iris-address|v1";
  static final String NAME_INFO = "iris-address-name|v1";
  static final String FILE_PREFIX = "iris-address-";
  static final String GIST_API = "https://api.github.com/gists/";
  static final long DELAY_MIN_MS = 30_000L;
  static final long DELAY_MAX_MS = 120_000L;
  /** The host writes exactly {"url":"wss://..." or null,"ts":<ms>}; anything else is refused. */
  private static final Pattern ADDRESS =
      Pattern.compile("\\{\"url\":(null|\"([^\"\\\\]*)\"),\"ts\":(\\d{1,18})\\}");
  private static final Pattern GIST_ID = Pattern.compile("[0-9a-f]{1,64}");

  /** One device's address: the tunnel's WebSocket URL (null once withdrawn), and when it was written. */
  static final class Address {
    final String url;
    final long ts;

    Address(String url, long ts) {
      this.url = url;
      this.ts = ts;
    }
  }

  /** One gist check: status is "ok" (address set), "unchanged" (304), "missing", or "error". */
  static final class Result {
    final String status;
    final Address address;
    final String etag;

    Result(String status, Address address, String etag) {
      this.status = status;
      this.address = address;
      this.etag = etag;
    }
  }

  private RemoteAddress() {}

  static byte[] addressKey(String token) throws GeneralSecurityException {
    return hkdf(token.getBytes(StandardCharsets.UTF_8), ADDRESS_INFO, 32);
  }

  /** The gist file that holds one device's address. Derived from the token, so the name alone identifies no device. */
  static String fileName(String token) throws GeneralSecurityException {
    return FILE_PREFIX + ControlCrypto.hex(hkdf(token.getBytes(StandardCharsets.UTF_8), NAME_INFO, 12));
  }

  /** Opens one sealed address. Null when it does not open under this token, or is not an address. */
  static Address open(String token, byte[] sealed) {
    try {
      return parse(ControlCrypto.open(addressKey(token), sealed));
    } catch (GeneralSecurityException | RuntimeException e) {
      return null;
    }
  }

  /** The address in the host's own shape, or null. */
  static Address parse(String text) {
    Matcher m = ADDRESS.matcher(text);
    if (!m.matches()) return null;
    String url = "null".equals(m.group(1)) ? null : m.group(2);
    return new Address(url, Long.parseLong(m.group(3)));
  }

  /** How long to wait before the next gist check, after this many checks in a row that brought nothing new: 30 s, 1 min, then 2 min. */
  static long delayMs(int misses) {
    return Math.min(DELAY_MAX_MS, DELAY_MIN_MS << Math.min(Math.max(misses, 0), 3));
  }

  /** A candidate at least as new as the newest seen replaces it. Equal timestamps count as newer, as they do on the phone's web side. */
  static boolean isNewer(long seenTs, long candidateTs) {
    return candidateTs >= seenTs;
  }

  /** The rungs with this tunnel added between the LAN ones and the loopback one, which is where the walk expects tunnels. */
  static List<String> insertTunnel(List<String> urls, String url) {
    List<String> out = new ArrayList<>(urls);
    int at = out.size();
    for (int i = 0; i < out.size(); i++) {
      String u = out.get(i);
      if (u.startsWith("wss://") || u.contains("127.0.0.1")) {
        at = i;
        break;
      }
    }
    out.add(at, url);
    return out;
  }

  /** The old tunnel's place takes the new address. With no old tunnel listed, the new one is inserted. */
  static List<String> replaceTunnel(List<String> urls, String oldUrl, String newUrl) {
    List<String> out = new ArrayList<>(urls);
    if (out.contains(newUrl)) {
      if (oldUrl != null && !oldUrl.equals(newUrl)) out.remove(oldUrl);
      return out;
    }
    int at = oldUrl == null ? -1 : out.indexOf(oldUrl);
    if (at >= 0) {
      out.set(at, newUrl);
      return out;
    }
    return insertTunnel(out, newUrl);
  }

  static List<String> removeUrl(List<String> urls, String url) {
    List<String> out = new ArrayList<>(urls);
    out.remove(url);
    return out;
  }

  /** What one gist check changes: the rungs to use, the newest address seen, and whether the rungs moved. */
  static final class Outcome {
    final List<String> urls;
    final long ts;
    /** The tunnel URL the newest address named, "" when it was withdrawn. */
    final String url;
    final boolean changed;

    Outcome(List<String> urls, long ts, String url, boolean changed) {
      this.urls = urls;
      this.ts = ts;
      this.url = url;
      this.changed = changed;
    }
  }

  /**
   * Applies one gist check to the rungs. Only an ok result at least as new as the newest address seen, naming a wss
   * tunnel or a withdrawal, counts. Anything else leaves the rungs, the timestamp and the URL as they were.
   */
  static Outcome apply(List<String> urls, long seenTs, String seenUrl, Result result) {
    Address address = result.address;
    boolean fresh =
        "ok".equals(result.status)
            && address != null
            && (address.url == null || address.url.startsWith("wss://"))
            && isNewer(seenTs, address.ts);
    if (!fresh) return new Outcome(urls, seenTs, seenUrl, false);
    String oldUrl = seenUrl == null || seenUrl.isEmpty() ? null : seenUrl;
    List<String> next;
    if (address.url == null) next = oldUrl == null ? urls : removeUrl(urls, oldUrl);
    else next = replaceTunnel(urls, oldUrl, address.url);
    String url = address.url == null ? "" : address.url;
    return new Outcome(next, address.ts, url, !next.equals(urls));
  }

  /**
   * Reads this device's sealed address from the gist, asking GitHub for the gist by its ID only (no username). The ETag
   * makes an unchanged gist a 304. Blocking: the service runs it on its own thread.
   */
  static Result fetch(OkHttpClient client, String gistId, String token, String etag) {
    if (gistId == null || !GIST_ID.matcher(gistId).matches()) return new Result("error", null, "");
    Request.Builder request =
        new Request.Builder().url(GIST_API + gistId).header("Accept", "application/vnd.github+json");
    if (etag != null && !etag.isEmpty()) request.header("If-None-Match", etag);
    try (Response res = client.newCall(request.build()).execute()) {
      if (res.code() == 304) return new Result("unchanged", null, etag == null ? "" : etag);
      if (res.code() == 404) return new Result("missing", null, "");
      if (!res.isSuccessful() || res.body() == null) return new Result("error", null, "");
      JSONObject files = new JSONObject(res.body().string()).optJSONObject("files");
      JSONObject file = files == null ? null : files.optJSONObject(fileName(token));
      if (file == null || file.optBoolean("truncated", false)) return new Result("missing", null, "");
      byte[] sealed = android.util.Base64.decode(file.optString("content", ""), android.util.Base64.DEFAULT);
      Address address = open(token, sealed);
      if (address == null) return new Result("error", null, "");
      String tag = res.header("ETag", "");
      return new Result("ok", address, tag == null ? "" : tag);
    } catch (Exception e) {
      return new Result("error", null, "");
    }
  }

  /** HKDF-SHA256 (RFC 5869) with no salt, for output up to 32 bytes: one block, so T(1) is the whole expansion. */
  private static byte[] hkdf(byte[] ikm, String info, int length) throws GeneralSecurityException {
    byte[] prk = hmac(new byte[32], ikm);
    byte[] block = hmac(prk, concat(info.getBytes(StandardCharsets.US_ASCII), new byte[] {1}));
    return Arrays.copyOf(block, length);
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
