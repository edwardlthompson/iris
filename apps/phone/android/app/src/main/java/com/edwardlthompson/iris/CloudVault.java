package com.edwardlthompson.iris;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Hardware-backed Android Keystore vault for mirrored cloud API keys (DECISIONS CO-1, BUILD_PLAN #117).
 * Raw secrets are encrypted with AES-256-GCM under a non-exportable Keystore key and never logged
 * or returned to the WebView. Only wiped when the user explicitly clicks Disconnect / Unpair or Clear.
 */
final class CloudVault {
  private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
  private static final String KEY_ALIAS = "iris_cloud_vault_v1";
  private static final String PREFS = "iris_cloud_vault";
  private static final String PREF_IV = "iv";
  private static final String PREF_CT = "ct";
  private static final String PREF_SYNCED_AT = "synced_at";
  private static final String PREF_PROVIDERS = "providers";
  private static final int GCM_TAG_BITS = 128;

  private CloudVault() {}

  private static SecretKey getOrCreateKey() throws Exception {
    KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
    ks.load(null);
    if (ks.containsAlias(KEY_ALIAS)) {
      KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
      if (entry instanceof KeyStore.SecretKeyEntry) {
        return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
      }
    }
    KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
    KeyGenParameterSpec spec =
        new KeyGenParameterSpec.Builder(
                KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build();
    kg.init(spec);
    return kg.generateKey();
  }

  private static SharedPreferences prefs(Context ctx) {
    return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
  }

  static synchronized List<String> saveKeys(Context ctx, JSONObject incoming) throws Exception {
    JSONObject merged = loadKeys(ctx);
    List<String> keysToPut = new ArrayList<>();
    if (incoming != null) {
      Iterator<String> it = incoming.keys();
      while (it.hasNext()) {
        String k = it.next();
        String v = incoming.optString(k, "").trim();
        if (!v.isEmpty()) merged.put(k, v);
      }
    }
    Iterator<String> mit = merged.keys();
    while (mit.hasNext()) keysToPut.add(mit.next());
    SecretKey key = getOrCreateKey();
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE, key);
    byte[] iv = cipher.getIV();
    byte[] ct = cipher.doFinal(merged.toString().getBytes(StandardCharsets.UTF_8));
    JSONArray arr = new JSONArray();
    for (String p : keysToPut) arr.put(p);
    prefs(ctx)
        .edit()
        .putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
        .putString(PREF_CT, Base64.encodeToString(ct, Base64.NO_WRAP))
        .putString(PREF_PROVIDERS, arr.toString())
        .putLong(PREF_SYNCED_AT, System.currentTimeMillis())
        .apply();
    return keysToPut;
  }

  static synchronized JSONObject loadKeys(Context ctx) {
    SharedPreferences p = prefs(ctx);
    String ivB64 = p.getString(PREF_IV, "");
    String ctB64 = p.getString(PREF_CT, "");
    if (ivB64.isEmpty() || ctB64.isEmpty()) return new JSONObject();
    try {
      SecretKey key = getOrCreateKey();
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
      byte[] ct = Base64.decode(ctB64, Base64.NO_WRAP);
      cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
      byte[] pt = cipher.doFinal(ct);
      return new JSONObject(new String(pt, StandardCharsets.UTF_8));
    } catch (Exception ignored) {
      return new JSONObject();
    }
  }

  static synchronized JSONObject status(Context ctx) {
    SharedPreferences p = prefs(ctx);
    JSONObject out = new JSONObject();
    JSONArray providers = new JSONArray();
    try {
      providers = new JSONArray(p.getString(PREF_PROVIDERS, "[]"));
    } catch (Exception ignored) {
      /* empty list */
    }
    try {
      out.put("count", providers.length());
      out.put("providers", providers);
      out.put("syncedAt", p.getLong(PREF_SYNCED_AT, 0L));
      out.put("backedBy", "android-keystore");
    } catch (Exception ignored) {
      /* unreachable */
    }
    return out;
  }

  static synchronized void clear(Context ctx) {
    prefs(ctx).edit().clear().apply();
  }

  private static String readStream(InputStream is) throws Exception {
    if (is == null) return "";
    BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
    StringBuilder sb = new StringBuilder();
    String line;
    while ((line = br.readLine()) != null) sb.append(line);
    br.close();
    return sb.toString();
  }

  private static JSONObject httpJson(String method, String urlStr, JSONObject headers, JSONObject body)
      throws Exception {
    HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
    conn.setRequestMethod(method);
    conn.setConnectTimeout(15000);
    conn.setReadTimeout(60000);
    if (headers != null) {
      Iterator<String> it = headers.keys();
      while (it.hasNext()) {
        String k = it.next();
        conn.setRequestProperty(k, headers.optString(k, ""));
      }
    }
    if (body != null) {
      conn.setDoOutput(true);
      conn.setRequestProperty("Content-Type", "application/json");
      byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
      try (OutputStream os = conn.getOutputStream()) {
        os.write(bytes);
      }
    }
    int code = conn.getResponseCode();
    String resp = readStream(code >= 400 ? conn.getErrorStream() : conn.getInputStream());
    conn.disconnect();
    if (code < 200 || code >= 300) {
      throw new IllegalStateException("Cloud API returned HTTP " + code);
    }
    return resp.isEmpty() ? new JSONObject() : new JSONObject(resp);
  }

  static JSONObject directChat(
      Context ctx, String provider, String model, JSONArray messages, int maxTokens) throws Exception {
    JSONObject keys = loadKeys(ctx);
    String[] order = {"venice", "openai", "deepseek", "anthropic", "gemini"};
    String chosen = provider == null ? "" : provider.trim().toLowerCase();
    if (chosen.isEmpty() || keys.optString(chosen, "").isEmpty()) {
      chosen = "";
      for (String p : order) {
        if (!keys.optString(p, "").isEmpty()) {
          chosen = p;
          break;
        }
      }
    }
    if (chosen.isEmpty()) {
      throw new IllegalStateException("No synced cloud API keys in Android Keystore.");
    }
    String apiKey = keys.optString(chosen, "").trim();
    String m = model == null ? "" : model.trim();
    JSONObject headers = new JSONObject();
    JSONObject body = new JSONObject();
    String text = "";
    int tokens = 0;
    double costPerTok = 0.000002;
    if ("anthropic".equals(chosen)) {
      if (m.isEmpty()) m = "claude-sonnet-4-20250514";
      headers.put("x-api-key", apiKey);
      headers.put("anthropic-version", "2023-06-01");
      body.put("model", m);
      body.put("max_tokens", maxTokens > 0 ? maxTokens : 2048);
      body.put("messages", messages);
      JSONObject data = httpJson("POST", "https://api.anthropic.com/v1/messages", headers, body);
      JSONArray content = data.optJSONArray("content");
      StringBuilder sb = new StringBuilder();
      if (content != null) {
        for (int i = 0; i < content.length(); i++) {
          JSONObject c = content.optJSONObject(i);
          if (c != null && "text".equals(c.optString("type"))) sb.append(c.optString("text", ""));
        }
      }
      text = sb.toString();
      JSONObject usage = data.optJSONObject("usage");
      if (usage != null) tokens = usage.optInt("input_tokens") + usage.optInt("output_tokens");
      costPerTok = 0.000003;
    } else if ("gemini".equals(chosen)) {
      if (m.isEmpty()) m = "gemini-2.5-flash";
      headers.put("x-goog-api-key", apiKey);
      JSONArray contents = new JSONArray();
      for (int i = 0; i < messages.length(); i++) {
        JSONObject msg = messages.optJSONObject(i);
        if (msg == null) continue;
        String role = "assistant".equals(msg.optString("role")) ? "model" : "user";
        JSONObject part = new JSONObject().put("text", msg.optString("content", ""));
        contents.put(new JSONObject().put("role", role).put("parts", new JSONArray().put(part)));
      }
      body.put("contents", contents);
      body.put("generationConfig", new JSONObject().put("maxOutputTokens", maxTokens > 0 ? maxTokens : 2048));
      String url =
          "https://generativelanguage.googleapis.com/v1beta/models/"
              + android.net.Uri.encode(m)
              + ":generateContent";
      JSONObject data = httpJson("POST", url, headers, body);
      JSONArray cands = data.optJSONArray("candidates");
      if (cands != null && cands.length() > 0) {
        JSONObject c0 = cands.optJSONObject(0);
        JSONArray parts = c0 != null && c0.optJSONObject("content") != null ? c0.optJSONObject("content").optJSONArray("parts") : null;
        StringBuilder sb = new StringBuilder();
        if (parts != null) {
          for (int i = 0; i < parts.length(); i++) {
            JSONObject pt = parts.optJSONObject(i);
            if (pt != null) sb.append(pt.optString("text", ""));
          }
        }
        text = sb.toString();
      }
      JSONObject usage = data.optJSONObject("usageMetadata");
      if (usage != null) tokens = usage.optInt("promptTokenCount") + usage.optInt("candidatesTokenCount");
      costPerTok = 0.000001;
    } else {
      String endpoint =
          "venice".equals(chosen)
              ? "https://api.venice.ai/api/v1/chat/completions"
              : "deepseek".equals(chosen)
                  ? "https://api.deepseek.com/chat/completions"
                  : "https://api.openai.com/v1/chat/completions";
      if (m.isEmpty()) {
        m =
            "venice".equals(chosen)
                ? "llama-3.3-70b"
                : "deepseek".equals(chosen) ? "deepseek-chat" : "gpt-4o-mini";
      }
      headers.put("Authorization", "Bearer " + apiKey);
      body.put("model", m);
      body.put("messages", messages);
      body.put("max_tokens", maxTokens > 0 ? maxTokens : 2048);
      JSONObject data = httpJson("POST", endpoint, headers, body);
      JSONArray choices = data.optJSONArray("choices");
      if (choices != null && choices.length() > 0) {
        JSONObject ch = choices.optJSONObject(0);
        if (ch != null && ch.optJSONObject("message") != null) {
          text = ch.optJSONObject("message").optString("content", "");
        }
      }
      m = data.optString("model", m);
      JSONObject usage = data.optJSONObject("usage");
      if (usage != null) tokens = usage.optInt("prompt_tokens") + usage.optInt("completion_tokens");
    }
    return new JSONObject()
        .put("provider", chosen)
        .put("model", m)
        .put("text", text)
        .put("tokens", tokens)
        .put("costUsd", Math.round(tokens * costPerTok * 1_000_000d) / 1_000_000d);
  }

  static JSONObject directImage(Context ctx, String provider, String model, String prompt, int width, int height)
      throws Exception {
    JSONObject keys = loadKeys(ctx);
    String chosen = provider == null ? "" : provider.trim().toLowerCase();
    if (chosen.isEmpty() || keys.optString(chosen, "").isEmpty()) {
      chosen = !keys.optString("venice", "").isEmpty() ? "venice" : !keys.optString("openai", "").isEmpty() ? "openai" : "";
    }
    if (chosen.isEmpty()) throw new IllegalStateException("No cloud image key synced in Android Keystore.");
    String apiKey = keys.optString(chosen, "").trim();
    JSONObject headers = new JSONObject().put("Authorization", "Bearer " + apiKey);
    String endpoint =
        "venice".equals(chosen)
            ? "https://api.venice.ai/api/v1/images/generations"
            : "https://api.openai.com/v1/images/generations";
    JSONObject body = new JSONObject()
        .put("prompt", prompt)
        .put("model", model == null || model.isEmpty() ? ("venice".equals(chosen) ? "fluently-xl" : "gpt-image-1") : model)
        .put("size", Math.max(256, width) + "x" + Math.max(256, height));
    if ("openai".equals(chosen)) body.put("response_format", "b64_json");
    JSONObject data = httpJson("POST", endpoint, headers, body);
    JSONArray arr = data.optJSONArray("data");
    JSONArray images = data.optJSONArray("images");
    String b64 = "";
    if (arr != null && arr.length() > 0 && arr.optJSONObject(0) != null) {
      b64 = arr.optJSONObject(0).optString("b64_json", "");
    } else if (images != null && images.length() > 0) {
      b64 = images.optString(0, "");
    }
    return new JSONObject().put("provider", chosen).put("base64", b64);
  }

  static JSONObject cloudCodingRun(
      Context ctx, String vendor, String action, String repoUrl, String prompt, String runId) throws Exception {
    JSONObject keys = loadKeys(ctx);
    String v = vendor == null ? "" : vendor.trim().toLowerCase();
    String act = action == null ? "launch" : action.trim().toLowerCase();
    JSONObject headers = new JSONObject();
    if ("cursor".equals(v)) {
      String key = keys.optString("cursor", "").trim();
      if (key.isEmpty()) throw new IllegalStateException("Cursor API key not synced.");
      String basic = Base64.encodeToString((key + ":").getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
      headers.put("authorization", "Basic " + basic);
      if ("status".equals(act)) {
        return httpJson("GET", "https://api.cursor.com/v0/agents/" + android.net.Uri.encode(runId), headers, null);
      }
      JSONObject body = new JSONObject()
          .put("prompt", new JSONObject().put("text", prompt))
          .put("source", new JSONObject().put("repository", repoUrl));
      return httpJson("POST", "https://api.cursor.com/v0/agents", headers, body);
    }
    if ("claude".equals(v)) {
      String key = keys.optString("anthropic", "").trim();
      String agentId = keys.optString("claudeAgent", "").trim();
      String envId = keys.optString("claudeEnvironment", "").trim();
      if (key.isEmpty() || agentId.isEmpty() || envId.isEmpty()) {
        throw new IllegalStateException("Claude Managed Agents credentials not synced.");
      }
      headers.put("x-api-key", key);
      headers.put("anthropic-version", "2023-06-01");
      headers.put("anthropic-beta", "managed-agents-2026-04-01");
      if ("status".equals(act)) {
        return httpJson("GET", "https://api.anthropic.com/v1/sessions/" + android.net.Uri.encode(runId), headers, null);
      }
      String text = "Repository: " + repoUrl + "\n\n" + prompt;
      JSONObject evt = new JSONObject()
          .put("type", "user.message")
          .put("content", new JSONArray().put(new JSONObject().put("type", "text").put("text", text)));
      JSONObject body = new JSONObject()
          .put("agent", agentId)
          .put("environment_id", envId)
          .put("title", prompt.length() > 80 ? prompt.substring(0, 80) : prompt)
          .put("initial_events", new JSONArray().put(evt));
      return httpJson("POST", "https://api.anthropic.com/v1/sessions", headers, body);
    }
    if ("antigravity".equals(v)) {
      String key = keys.optString("gemini", "").trim();
      String agent = keys.optString("antigravityAgent", "antigravity-preview-09-2026").trim();
      if (key.isEmpty()) throw new IllegalStateException("Gemini API key not synced.");
      headers.put("x-goog-api-key", key);
      if ("status".equals(act)) {
        return httpJson("GET", "https://generativelanguage.googleapis.com/v1beta/interactions/" + android.net.Uri.encode(runId), headers, null);
      }
      JSONObject src = new JSONObject().put("type", "repository").put("source", repoUrl).put("target", "/workspace/repo");
      JSONObject body = new JSONObject()
          .put("agent", agent.isEmpty() ? "antigravity-preview-09-2026" : agent)
          .put("input", prompt)
          .put("environment", new JSONObject().put("type", "remote").put("sources", new JSONArray().put(src)));
      return httpJson("POST", "https://generativelanguage.googleapis.com/v1beta/interactions", headers, body);
    }
    throw new IllegalStateException("Unsupported offline cloud coding vendor: " + v);
  }
}
