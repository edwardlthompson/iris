package com.edwardlthompson.iris;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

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
    dispatchShareIntent(getIntent(), webView);
    // Stay on Capacitor's own http://localhost origin so localStorage and Capacitor.Plugins.IrisLink
    // are never lost by jumping to http://127.0.0.1:8787 (live UI updates arrive via iris-ota / APK).
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView != null) dispatchShareIntent(intent, webView);
  }

  /** Forward Android ACTION_SEND share-sheet items into the WebView (D-011). */
  private void dispatchShareIntent(Intent intent, WebView webView) {
    if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
    try {
      String text = intent.getStringExtra(Intent.EXTRA_TEXT);
      String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
      Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
      String mime = intent.getType() == null ? "" : intent.getType();
      if ((text == null || text.isEmpty()) && stream == null) return;
      JSONObject payload = new JSONObject();
      payload.put("mime", mime);
      if (subject != null) payload.put("subject", subject);
      if (text != null) payload.put("text", text);
      if (stream != null) payload.put("uri", stream.toString());
      String js = "window.dispatchEvent(new CustomEvent('iris-share',{detail:" + payload.toString() + "}));";
      webView.post(() -> webView.evaluateJavascript(js, null));
      intent.setAction(Intent.ACTION_MAIN);
    } catch (Exception ignored) {
      // Malformed external intents are safely ignored.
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
