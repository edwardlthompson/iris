package com.edwardlthompson.iris;

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends BridgeActivity {

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(IrisLinkPlugin.class);
    super.onCreate(savedInstanceState);
    // The page answers true when it handled Back (sheet, chatbot, or the first press of an exit).
    // False means this press should leave the app.
    OnBackPressedCallback sheetBack =
        new OnBackPressedCallback(true) {
          @Override
          public void handleOnBackPressed() {
            WebView webView = getBridge() == null ? null : getBridge().getWebView();
            if (webView == null) {
              leaveApp(this);
              return;
            }
            webView.evaluateJavascript(
                "(window.irisBack && window.irisBack()) === true",
                (value) -> {
                  if (!"true".equals(value)) leaveApp(this);
                });
          }
        };
    getOnBackPressedDispatcher().addCallback(this, sheetBack);
  }

  @Override
  public void onStart() {
    super.onStart();
    WebView webView = getBridge().getWebView();
    if (webView == null) return;
    java.io.File otaDir = new java.io.File(getFilesDir(), "iris-ota");
    java.io.File otaIndex = new java.io.File(otaDir, "index.html");
    if (otaIndex.exists() && getBridge().getServerUrl() != null
        && !otaDir.getAbsolutePath().equals(getBridge().getServerBasePath())) {
      getBridge().setServerBasePath(otaDir.getAbsolutePath());
    }
    webView.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
    webView.getSettings().setSaveFormData(true);
    String current = webView.getUrl();
    if (current != null && current.contains(":8787")) return;
    new Thread(
            () -> {
              if (!liveUiReady()) return;
              runOnUiThread(
                  () -> {
                    if (isFinishing() || getBridge() == null) return;
                    WebView view = getBridge().getWebView();
                    if (view == null) return;
                    String url = view.getUrl();
                    if (url != null && url.contains(":8787")) return;
                    view.loadUrl("http://127.0.0.1:8787/?_r=" + System.currentTimeMillis());
                  });
            })
        .start();
  }

  /** True when this computer is serving the phone UI on the USB link. */
  private static boolean liveUiReady() {
    HttpURLConnection conn = null;
    try {
      conn = (HttpURLConnection) new URL("http://127.0.0.1:8787/app-version.js").openConnection();
      conn.setConnectTimeout(400);
      conn.setReadTimeout(400);
      conn.setUseCaches(false);
      if (conn.getResponseCode() != 200) return false;
      byte[] buf = new byte[512];
      int n = conn.getInputStream().read(buf);
      return n > 0 && new String(buf, 0, n, StandardCharsets.UTF_8).contains("UI_VERSION");
    } catch (Exception ignored) {
      return false;
    } finally {
      if (conn != null) conn.disconnect();
    }
  }

  /** Hands a back press to the system's own handling, which leaves the app as it always did. */
  private void leaveApp(OnBackPressedCallback sheetBack) {
    sheetBack.setEnabled(false);
    getOnBackPressedDispatcher().onBackPressed();
    sheetBack.setEnabled(true);
  }

  @Override
  public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    if (requestCode == IrisLinkPlugin.REQ_NOTIFY && IrisLinkPlugin.current != null) {
      IrisLinkPlugin.current.onNotificationResult();
    }
    if (requestCode == IrisLinkPlugin.REQ_MIC && IrisLinkPlugin.current != null) {
      IrisLinkPlugin.current.onMicResult();
    }
  }

  @Override
  public void onResume() {
    super.onResume();
    // The screen stays on while Iris is open, so a reply can be read without touching the phone.
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    IrisLinkService.setAppForeground(true);
  }

  @Override
  public void onPause() {
    IrisLinkService.setAppForeground(false);
    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    super.onPause();
  }

  @Override
  public void onTrimMemory(int level) {
    super.onTrimMemory(level);
    if (level >= TRIM_MEMORY_UI_HIDDEN) {
      WebView webView = getBridge() == null ? null : getBridge().getWebView();
      if (webView != null) {
        webView.clearCache(false);
      }
    }
  }
}
