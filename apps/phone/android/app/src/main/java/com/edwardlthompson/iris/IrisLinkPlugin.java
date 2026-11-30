package com.edwardlthompson.iris;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

/** Bridge between the web app and {@link IrisLinkService}, plus the onboarding permissions. */
@CapacitorPlugin(name = "IrisLink")
public class IrisLinkPlugin extends Plugin {
  /** Request code for the notification permission dialog (forwarded from MainActivity). */
  static final int REQ_NOTIFY = 4101;
  /** Request code for the microphone permission dialog (forwarded from MainActivity). */
  static final int REQ_MIC = 4102;

  /** The registered instance, so MainActivity can deliver the permission dialog result. */
  static volatile IrisLinkPlugin current;

  private PluginCall pendingNotify;
  private PluginCall pendingMic;
  private PluginCall activeListen;
  private SpeechRecognizer recognizer;

  public IrisLinkPlugin() {
    current = this;
  }

  @PluginMethod
  public void start(PluginCall call) {
    JSArray raw = call.getArray("urls");
    String token = call.getString("token", "");
    if (raw == null || token == null || token.isEmpty()) {
      call.reject("urls and token are required");
      return;
    }
    List<String> urls = new ArrayList<>();
    for (int i = 0; i < raw.length(); i++) {
      try {
        String u = raw.getString(i);
        if (u != null && !u.isEmpty()) urls.add(u);
      } catch (JSONException ignored) {
        /* skip a malformed entry */
      }
    }
    if (urls.isEmpty()) {
      call.reject("no host urls");
      return;
    }
    IrisLinkService.start(getContext(), urls, token);
    call.resolve();
  }

  @PluginMethod
  public void stop(PluginCall call) {
    IrisLinkService.stop(getContext());
    call.resolve();
  }

  @PluginMethod
  public void status(PluginCall call) {
    JSObject out = new JSObject();
    out.put("running", IrisLinkService.isRunning());
    out.put("connected", IrisLinkService.isConnected());
    out.put("url", IrisLinkService.currentUrl());
    call.resolve(out);
  }

  /**
   * Opens one of the setup pages from the onboarding sheet in the system browser or Play Store.
   * Only the Tailscale pages are allowed, so the web page cannot send the phone anywhere else.
   */
  @PluginMethod
  public void openUrl(PluginCall call) {
    String url = call.getString("url", "");
    Uri uri = Uri.parse(url == null ? "" : url);
    boolean allowed = "https".equals(uri.getScheme())
        && ("play.google.com".equals(uri.getHost()) || "tailscale.com".equals(uri.getHost()));
    if (!allowed || getActivity() == null) {
      call.reject("url not allowed");
      return;
    }
    getActivity().startActivity(new Intent(Intent.ACTION_VIEW, uri));
    call.resolve();
  }

  /** Onboarding: which of the two background permissions are already in place. */
  @PluginMethod
  public void permissions(PluginCall call) {
    call.resolve(permissionState());
  }

  /** Onboarding: ask for notification permission (Android 13+ shows a system dialog). */
  @PluginMethod
  public void requestNotifications(PluginCall call) {
    if (notificationsGranted() || Build.VERSION.SDK_INT < 33 || getActivity() == null) {
      call.resolve(permissionState());
      return;
    }
    pendingNotify = call;
    ActivityCompat.requestPermissions(
        getActivity(), new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY);
  }

  /** Onboarding: ask Android to exempt Iris from battery optimization (the "Unrestricted" setting). */
  @PluginMethod
  public void requestUnrestricted(PluginCall call) {
    if (!batteryUnrestricted() && getActivity() != null) {
      Intent intent = new Intent(
          Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
          Uri.parse("package:" + getContext().getPackageName()));
      getActivity().startActivity(intent);
    }
    // The page checks again when it comes back into view.
    call.resolve(permissionState());
  }

  /** Fallback for OEM settings the system dialog does not cover: opens this app's settings page. */
  @PluginMethod
  public void openAppSettings(PluginCall call) {
    if (getActivity() != null) {
      Intent intent = new Intent(
          Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
          Uri.fromParts("package", getContext().getPackageName(), null));
      getActivity().startActivity(intent);
    }
    call.resolve();
  }

  /** Called by MainActivity when the notification permission dialog closes. */
  void onNotificationResult() {
    PluginCall call = pendingNotify;
    pendingNotify = null;
    if (call != null) call.resolve(permissionState());
  }

  /** Voice input: ask for the microphone (needed before dictation). */
  @PluginMethod
  public void requestMic(PluginCall call) {
    if (micGranted() || getActivity() == null) {
      call.resolve(micState());
      return;
    }
    pendingMic = call;
    ActivityCompat.requestPermissions(
        getActivity(), new String[] {Manifest.permission.RECORD_AUDIO}, REQ_MIC);
  }

  /** Called by MainActivity when the microphone dialog closes. */
  void onMicResult() {
    PluginCall call = pendingMic;
    pendingMic = null;
    if (call != null) call.resolve(micState());
  }

  /**
   * Voice input: listen with Android's speech recognizer. Partial text is sent as "speechPartial"
   * events while the user speaks; the call resolves with the final text when they stop.
   */
  @PluginMethod
  public void listen(PluginCall call) {
    Activity activity = getActivity();
    if (activity == null || !micGranted()) {
      call.reject("microphone not allowed");
      return;
    }
    if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
      call.reject("speech recognition not available on this phone");
      return;
    }
    activity.runOnUiThread(() -> startRecognizer(call));
  }

  /** Voice input: stop listening now; the pending listen call resolves with what was heard. */
  @PluginMethod
  public void stopListening(PluginCall call) {
    Activity activity = getActivity();
    if (activity != null) {
      activity.runOnUiThread(() -> {
        if (recognizer != null) recognizer.stopListening();
      });
    }
    call.resolve();
  }

  private void startRecognizer(PluginCall call) {
    destroyRecognizer();
    // A new listen ends the one still waiting, so its JavaScript promise is not left pending.
    PluginCall previous = activeListen;
    activeListen = call;
    if (previous != null) previous.reject("dictation restarted");
    recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
    recognizer.setRecognitionListener(new RecognitionListener() {
      @Override
      public void onPartialResults(Bundle partial) {
        String text = firstResult(partial);
        if (text.isEmpty()) return;
        JSObject data = new JSObject();
        data.put("text", text);
        notifyListeners("speechPartial", data);
      }

      @Override
      public void onResults(Bundle results) {
        finishListen(firstResult(results), "");
      }

      @Override
      public void onError(int error) {
        // No speech or a timeout ends with nothing heard; the page keeps whatever it already has.
        finishListen("", "error " + error);
      }

      @Override public void onReadyForSpeech(Bundle params) {}
      @Override public void onBeginningOfSpeech() {}
      @Override public void onRmsChanged(float rmsdB) {}
      @Override public void onBufferReceived(byte[] buffer) {}
      @Override public void onEndOfSpeech() {}
      @Override public void onEvent(int eventType, Bundle params) {}
    });
    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
    intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
    intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    recognizer.startListening(intent);
  }

  /** Resolves the pending listen call once. */
  private void finishListen(String text, String error) {
    PluginCall call = activeListen;
    activeListen = null;
    destroyRecognizer();
    if (call == null) return;
    JSObject out = new JSObject();
    out.put("text", text);
    if (!error.isEmpty()) out.put("error", error);
    call.resolve(out);
  }

  private void destroyRecognizer() {
    if (recognizer != null) {
      recognizer.setRecognitionListener(null);
      recognizer.destroy();
      recognizer = null;
    }
  }

  private static String firstResult(Bundle bundle) {
    if (bundle == null) return "";
    List<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
    return matches == null || matches.isEmpty() ? "" : matches.get(0);
  }

  private boolean micGranted() {
    return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
        == PackageManager.PERMISSION_GRANTED;
  }

  private JSObject micState() {
    JSObject out = new JSObject();
    out.put("microphone", micGranted());
    return out;
  }

  private JSObject permissionState() {
    JSObject out = new JSObject();
    out.put("notifications", notificationsGranted());
    out.put("unrestricted", batteryUnrestricted());
    return out;
  }

  private boolean notificationsGranted() {
    Context context = getContext();
    if (Build.VERSION.SDK_INT >= 33
        && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) {
      return false;
    }
    return NotificationManagerCompat.from(context).areNotificationsEnabled();
  }

  private boolean batteryUnrestricted() {
    PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
    return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
  }
}
