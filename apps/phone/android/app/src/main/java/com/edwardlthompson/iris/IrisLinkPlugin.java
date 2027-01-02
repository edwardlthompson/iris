package com.edwardlthompson.iris;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.Voice;
import android.util.Base64;
import android.util.Log;
import android.view.HapticFeedbackConstants;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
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

  private static final String TAG = "IrisLinkPlugin";
  private final Handler mainHandler = new Handler(Looper.getMainLooper());
  private PluginCall pendingNotify;
  private PluginCall pendingMic;
  private PluginCall activeListen;
  private SpeechRecognizer recognizer;
  private boolean keepListening = false;
  private Runnable stopFallback;
  private StringBuilder continuousTranscript = new StringBuilder();
  private IrisSpeaker speaker;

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
    // The gist ID lets the service read the sealed tunnel address itself while the page is paused.
    IrisLinkService.start(getContext(), urls, token, call.getString("gist", ""));
    call.resolve();
  }

  @PluginMethod
  public void stop(PluginCall call) {
    IrisLinkService.stop(getContext());
    call.resolve();
  }

  /**
   * True once after a shade Disconnect so the WebView can clear {@code iris.deviceToken}.
   * Consuming clears the flag.
   */
  @PluginMethod
  public void consumePendingUnpair(PluginCall call) {
    JSObject out = new JSObject();
    out.put("pending", IrisLinkService.consumePendingUnpair(getContext()));
    call.resolve(out);
  }

  /**
   * Returns the persistently stored pairing config ({@code token}, {@code urls}, {@code gist}) so the WebView can
   * recover its pairing after an origin switch (e.g. localhost -> 127.0.0.1:8787) or WebView storage reset.
   * Only explicit user Disconnect clears these preferences.
   */
  @PluginMethod
  public void savedPair(PluginCall call) {
    android.content.SharedPreferences p =
        getContext().getSharedPreferences(IrisLinkService.PREFS, Context.MODE_PRIVATE);
    JSObject out = new JSObject();
    out.put("token", p.getString("token", ""));
    out.put("gist", p.getString("gist", ""));
    JSArray urls = new JSArray();
    try {
      org.json.JSONArray arr = new org.json.JSONArray(p.getString("urls", "[]"));
      for (int i = 0; i < arr.length(); i++) {
        String u = arr.optString(i, "");
        if (!u.isEmpty()) urls.put(u);
      }
    } catch (Exception ignored) {
      /* corrupt urls falls back to empty array */
    }
    out.put("urls", urls);
    call.resolve(out);
  }

  @PluginMethod
  public void status(PluginCall call) {
    JSObject out = new JSObject();
    out.put("running", IrisLinkService.isRunning());
    out.put("connected", IrisLinkService.isConnected());
    out.put("url", IrisLinkService.currentUrl());
    call.resolve(out);
  }

  /** Brings the Iris activity to the foreground so an agent's next UI action is visible. */
  @PluginMethod
  public void focusWindow(PluginCall call) {
    Activity activity = getActivity();
    if (activity == null) {
      call.reject("no activity");
      return;
    }
    activity.runOnUiThread(() -> {
      Intent bring = new Intent(getContext(), MainActivity.class);
      bring.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
      getContext().startActivity(bring);
      activity.getWindow().getDecorView().bringToFront();
      call.resolve();
    });
  }

  /** The title of the Iris window, for parity with the desktop activeWindow command. */
  @PluginMethod
  public void activeWindow(PluginCall call) {
    JSObject out = new JSObject();
    out.put("title", getContext().getString(R.string.app_name));
    call.resolve(out);
  }

  /** Capability probe: agents use this to confirm the Android shell is remotely operable. */
  @PluginMethod
  public void isRemotelyOperable(PluginCall call) {
    JSObject out = new JSObject();
    out.put("operable", true);
    out.put("platform", "android");
    call.resolve(out);
  }

  /**
   * Settings: whether a VPN is the active network, for the notice. Reads the network state only, which the manifest
   * already allows (ACCESS_NETWORK_STATE).
   */
  @PluginMethod
  public void vpn(PluginCall call) {
    JSObject out = new JSObject();
    out.put("active", vpnActive());
    call.resolve(out);
  }

  private boolean vpnActive() {
    ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
    if (cm == null) return false;
    Network network = cm.getActiveNetwork();
    if (network == null) return false;
    NetworkCapabilities caps = cm.getNetworkCapabilities(network);
    return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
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

  /** Opens a GitHub or Venmo link in the browser. */
  @PluginMethod
  public void openUrl(PluginCall call) {
    String url = call.getString("url", "");
    if (!UpdateSource.trustedLink(url)) {
      call.reject("link not allowed");
      return;
    }
    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(intent);
    call.resolve();
  }

  /**
   * Downloads a release APK into the app cache and hands it to the system installer. Android keeps the app's
   * data (pairing, settings, chats) because the update installs over the same package with the same signature.
   * Resolves {needsPermission: true} after opening "Install unknown apps" when Iris may not install yet.
   */
  @PluginMethod
  public void installUpdate(PluginCall call) {
    String url = call.getString("url", "");
    String name = call.getString("name", "");
    if (!UpdateSource.trustedApk(url, name)) {
      call.reject("not an Iris release APK");
      return;
    }
    Context ctx = getContext();
    if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
      Intent allow = new Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
      allow.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      ctx.startActivity(allow);
      JSObject out = new JSObject();
      out.put("needsPermission", true);
      call.resolve(out);
      return;
    }
    new Thread(() -> {
      try {
        java.io.File dir = new java.io.File(ctx.getCacheDir(), "updates");
        java.io.File[] old = dir.listFiles();
        if (old != null) for (java.io.File f : old) f.delete();
        if (!dir.isDirectory() && !dir.mkdirs()) throw new java.io.IOException("no cache folder");
        java.io.File apk = new java.io.File(dir, name);
        java.net.HttpURLConnection conn = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setConnectTimeout(15_000);
        conn.setReadTimeout(60_000);
        try (java.io.InputStream in = conn.getInputStream();
            java.io.OutputStream out = new java.io.FileOutputStream(apk)) {
          if (conn.getResponseCode() != 200) throw new java.io.IOException("HTTP " + conn.getResponseCode());
          byte[] buf = new byte[64 * 1024];
          for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        } finally {
          conn.disconnect();
        }
        Uri uri = androidx.core.content.FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apk);
        Intent install = new Intent(Intent.ACTION_VIEW);
        install.setDataAndType(uri, "application/vnd.android.package-archive");
        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(install);
        JSObject out = new JSObject();
        out.put("started", true);
        call.resolve(out);
      } catch (Exception e) {
        call.reject("download failed");
      }
    }, "iris-update").start();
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
    Log.i(TAG, "requestMic granted=" + micGranted() + " act=" + (getActivity() != null));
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
      Log.w(TAG, "listen rejected: activity=" + (activity != null) + " mic=" + micGranted());
      call.reject("microphone not allowed");
      return;
    }
    if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
      Log.w(TAG, "listen rejected: SpeechRecognizer unavailable");
      call.reject("speech recognition not available on this phone");
      return;
    }
    Log.i(TAG, "listen start");
    activity.runOnUiThread(() -> startRecognizer(call));
  }

  /** Voice input: stop listening now; the pending listen call resolves with what was heard. */
  @PluginMethod
  public void stopListening(PluginCall call) {
    Log.i(TAG, "stopListening active=" + (activeListen != null));
    keepListening = false;
    Activity activity = getActivity();
    if (activity != null) {
      activity.runOnUiThread(() -> {
        if (recognizer != null) recognizer.stopListening();
        clearStopFallback();
        if (activeListen != null) {
          stopFallback = () -> {
            if (activeListen != null) {
              Log.w(TAG, "stopListening fallback resolving");
              finishListen(continuousTranscript.toString(), "");
            }
          };
          mainHandler.postDelayed(stopFallback, 2000L);
        }
      });
    }
    call.resolve();
  }

  private void clearStopFallback() {
    if (stopFallback != null) {
      mainHandler.removeCallbacks(stopFallback);
      stopFallback = null;
    }
  }

  private IrisSpeaker speaker() {
    if (speaker == null) speaker = new IrisSpeaker(getContext());
    return speaker;
  }

  /**
   * Read-aloud with the phone's own voice, on the chosen audio channel. Resolves when the speech ends, with
   * stopped set when it was stopped. Rejects when the phone has no text-to-speech engine or it fails.
   */
  @PluginMethod
  public void speak(PluginCall call) {
    String text = call.getString("text", "");
    if (text == null || text.trim().isEmpty()) {
      call.reject("nothing to say");
      return;
    }
    Double rawRate = call.getDouble("rate", 1.0);
    float rate = (rawRate != null && !rawRate.isNaN() && !rawRate.isInfinite())
        ? Math.max(0.5f, Math.min(3.0f, rawRate.floatValue()))
        : 1.0f;
    // The web app's id for this line. The "speechStarted" notice carries it back, so the app knows which line is being heard.
    String speechId = call.getString("id", "");
    speaker()
        .speak(
            text,
            call.getString("channel", "media"),
            call.getString("voice", ""),
            rate,
            () -> {
              JSObject started = new JSObject();
              started.put("id", speechId);
              notifyListeners("speechStarted", started);
            },
            error -> {
              if (error == null) {
                call.resolve();
              } else if ("stopped".equals(error)) {
                JSObject out = new JSObject();
                out.put("stopped", true);
                call.resolve(out);
              } else {
                call.reject(error);
              }
            });
  }

  /** Read-aloud: stop what the phone is saying now. */
  @PluginMethod
  public void stopSpeaking(PluginCall call) {
    speaker().stop();
    call.resolve();
  }

  /** Syncs the web read-aloud toggle/channel/voice to SharedPreferences so background briefings match. */
  @PluginMethod
  public void setBriefingTtsPrefs(PluginCall call) {
    IrisLinkService.setBriefingTtsPrefs(
        getContext(),
        call.getString("mode", null),
        call.getString("channel", null),
        call.getString("voice", null));
    call.resolve();
  }

  /** Returns the per-bot JSON map of briefing keys already spoken on this Android device. */
  @PluginMethod
  public void briefingSpoken(PluginCall call) {
    JSObject out = new JSObject();
    try {
      out.put("map", new JSObject(IrisLinkService.spokenBriefingsJson(getContext())));
    } catch (JSONException ignored) {
      out.put("map", new JSObject());
    }
    call.resolve(out);
  }

  /** Queues and speaks a briefing script once, sharing dedupe state with {@link IrisLinkService}. */
  @PluginMethod
  public void speakBriefing(PluginCall call) {
    String botId = call.getString("botId", "default");
    String key = call.getString("key", "");
    String text = call.getString("text", "");
    String channel = call.getString("channel", null);
    String voice = call.getString("voice", null);
    String res = IrisLinkService.speakBriefingIfUnseen(getContext(), botId, key, text, channel, voice);
    JSObject out = new JSObject();
    out.put("spoke", "queued".equals(res));
    out.put("reason", res);
    call.resolve(out);
  }

  /** Read-aloud: the phone's text-to-speech voices, as { name, lang } for the Voice list. */
  @PluginMethod
  public void voices(PluginCall call) {
    speaker()
        .listVoices(
            (list, error) -> {
              if (error != null) {
                call.reject(error);
                return;
              }
              JSArray arr = new JSArray();
              for (Voice v : list) {
                if (v == null || v.getName() == null) continue;
                JSObject o = new JSObject();
                o.put("name", v.getName());
                o.put("lang", v.getLocale() == null ? "" : v.getLocale().toLanguageTag());
                arr.put(o);
              }
              JSObject out = new JSObject();
              out.put("voices", arr);
              call.resolve(out);
            });
  }

  @Override
  protected void handleOnDestroy() {
    if (speaker != null) speaker.close();
    super.handleOnDestroy();
  }

  /**
   * Haptic feedback for an app event (haptics.js). The kind maps to a system feedback constant; the system still
   * applies the user's haptic setting.
   */
  @PluginMethod
  public void haptic(PluginCall call) {
    int constant = hapticConstant(call.getString("kind", ""), Build.VERSION.SDK_INT);
    Activity activity = getActivity();
    if (constant >= 0 && activity != null) {
      activity.runOnUiThread(() -> {
        if (activity.getWindow() != null) activity.getWindow().getDecorView().performHapticFeedback(constant);
      });
    }
    call.resolve();
  }

  /** The system feedback constant for a haptic kind, with fallbacks for older Android. -1 for a kind it does not know. */
  static int hapticConstant(String kind, int sdkInt) {
    if (kind == null) return -1;
    switch (kind) {
      case "send": return HapticFeedbackConstants.VIRTUAL_KEY;
      case "done": return sdkInt >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.KEYBOARD_TAP;
      case "attention": return HapticFeedbackConstants.LONG_PRESS;
      case "error": return sdkInt >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS;
      case "stop": return HapticFeedbackConstants.CONTEXT_CLICK;
      case "select": return sdkInt >= 34 ? HapticFeedbackConstants.SEGMENT_TICK : HapticFeedbackConstants.CLOCK_TICK;
      default: return -1;
    }
  }

  private void startRecognizer(PluginCall call) {
    clearStopFallback();
    destroyRecognizer();
    // A new listen ends the one still waiting, so its JavaScript promise is not left pending.
    PluginCall previous = activeListen;
    activeListen = call;
    keepListening = true;
    continuousTranscript = new StringBuilder();
    if (previous != null) previous.reject("dictation restarted");
    launchRecognizerSession();
  }

  private void launchRecognizerSession() {
    destroyRecognizer();
    if (activeListen == null || !keepListening) return;
    recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
    recognizer.setRecognitionListener(new RecognitionListener() {
      @Override
      public void onPartialResults(Bundle partial) {
        String text = firstResult(partial);
        if (text.isEmpty()) return;
        String combined = continuousTranscript.length() > 0 ? continuousTranscript + " " + text : text;
        JSObject data = new JSObject();
        data.put("text", combined);
        notifyListeners("speechPartial", data);
      }

      @Override
      public void onResults(Bundle results) {
        String chunk = firstResult(results);
        Log.i(TAG, "onResults len=" + chunk.length() + " keep=" + keepListening);
        if (!chunk.isEmpty()) {
          if (continuousTranscript.length() > 0) continuousTranscript.append(' ');
          continuousTranscript.append(chunk);
        }
        if (keepListening && activeListen != null) {
          JSObject data = new JSObject();
          data.put("text", continuousTranscript.toString());
          notifyListeners("speechPartial", data);
          mainHandler.post(IrisLinkPlugin.this::launchRecognizerSession);
          return;
        }
        finishListen(continuousTranscript.toString(), "");
      }

      @Override
      public void onError(int error) {
        Log.w(TAG, "onError code=" + error + " keep=" + keepListening);
        // Silence timeouts restart seamlessly while user has not tapped Stop (STT-06).
        if (keepListening && activeListen != null
            && (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)) {
          mainHandler.post(IrisLinkPlugin.this::launchRecognizerSession);
          return;
        }
        finishListen(continuousTranscript.toString(), "error " + error);
      }

      @Override public void onReadyForSpeech(Bundle params) {
        Log.i(TAG, "onReadyForSpeech");
      }
      @Override public void onBeginningOfSpeech() {
        Log.i(TAG, "onBeginningOfSpeech");
      }
      @Override
      public void onRmsChanged(float rmsdB) {
        // Normalize Android SpeechRecognizer dB (-2..10 typical) into 0..1 for the shared VU meter.
        float norm = Math.max(0f, Math.min(1f, (rmsdB + 2f) / 12f));
        JSObject lvl = new JSObject();
        lvl.put("level", norm);
        lvl.put("peak", norm);
        lvl.put("clipping", rmsdB >= 9.5f);
        notifyListeners("speechLevel", lvl);
      }
      @Override public void onBufferReceived(byte[] buffer) {}
      @Override public void onEndOfSpeech() {
        Log.i(TAG, "onEndOfSpeech");
      }
      @Override public void onEvent(int eventType, Bundle params) {}
    });
    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
    intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
    intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    try {
      recognizer.startListening(intent);
      Log.i(TAG, "startListening dispatched");
    } catch (Exception e) {
      Log.e(TAG, "startListening failed", e);
      finishListen(continuousTranscript.toString(), "start failed: " + e.getMessage());
    }
  }

  /** Resolves the pending listen call once. */
  private void finishListen(String text, String error) {
    clearStopFallback();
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

  private byte[] pendingImageBytes;

  /** Open Android's native folder/file picker (ACTION_CREATE_DOCUMENT) and write a PNG image to the chosen location. */
  @PluginMethod
  public void saveImage(PluginCall call) {
    String filename = call.getString("filename", "iris-model-ladder.png");
    String base64 = call.getString("base64", "");
    if (base64 == null || base64.isEmpty()) {
      call.reject("base64 image data is required");
      return;
    }
    try {
      pendingImageBytes = Base64.decode(base64, Base64.DEFAULT);
    } catch (IllegalArgumentException e) {
      call.reject("Invalid base64 image data");
      return;
    }
    // Strip base64 from Capacitor's saved PluginCall so onSaveInstanceState never throws TransactionTooLargeException.
    call.getData().remove("base64");
    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
    intent.addCategory(Intent.CATEGORY_OPENABLE);
    intent.setType("image/png");
    intent.putExtra(Intent.EXTRA_TITLE, filename);
    startActivityForResult(call, intent, "onSaveImageResult");
  }

  @ActivityCallback
  private void onSaveImageResult(PluginCall call, ActivityResult result) {
    byte[] bytes = pendingImageBytes;
    pendingImageBytes = null;
    if (call == null) return;
    if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
      JSObject out = new JSObject();
      out.put("saved", false);
      out.put("cancelled", true);
      call.resolve(out);
      return;
    }
    Uri uri = result.getData().getData();
    if (bytes == null) {
      call.reject("Image data expired");
      return;
    }
    try (OutputStream os = getContext().getContentResolver().openOutputStream(uri)) {
      if (os == null) {
        call.reject("Could not open destination file");
        return;
      }
      os.write(bytes);
      os.flush();
      JSObject out = new JSObject();
      out.put("saved", true);
      out.put("uri", uri.toString());
      call.resolve(out);
    } catch (Exception e) {
      call.reject("Failed to write PNG: " + e.getMessage());
    }
  }

  private byte[] pendingDocumentBytes;

  /** The file types a bot can make. Anything else is saved as a plain binary file. */
  private static final java.util.Set<String> DOCUMENT_TYPES = new java.util.HashSet<>(java.util.Arrays.asList(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/pdf",
      "text/csv",
      "text/markdown",
      "text/plain",
      "text/html",
      "image/png",
      "image/svg+xml"));

  /** Open Android's file picker (ACTION_CREATE_DOCUMENT) and write a file a bot made: a spreadsheet, Word file, slides, PDF, and so on. */
  @PluginMethod
  public void saveDocument(PluginCall call) {
    String filename = call.getString("filename", "document");
    String rawMime = call.getString("mime", "application/octet-stream");
    String mime = rawMime == null ? "application/octet-stream" : rawMime.split(";")[0].trim().toLowerCase(java.util.Locale.ROOT);
    if (!DOCUMENT_TYPES.contains(mime)) mime = "application/octet-stream";
    String base64 = call.getString("base64", "");
    if (base64 == null || base64.isEmpty()) {
      call.reject("base64 document data is required");
      return;
    }
    try {
      pendingDocumentBytes = Base64.decode(base64, Base64.DEFAULT);
    } catch (IllegalArgumentException e) {
      call.reject("Invalid base64 document data");
      return;
    }
    // Strip base64 from Capacitor's saved PluginCall so onSaveInstanceState never throws TransactionTooLargeException.
    call.getData().remove("base64");
    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
    intent.addCategory(Intent.CATEGORY_OPENABLE);
    intent.setType(mime);
    intent.putExtra(Intent.EXTRA_TITLE, filename);
    startActivityForResult(call, intent, "onSaveDocumentResult");
  }

  @ActivityCallback
  private void onSaveDocumentResult(PluginCall call, ActivityResult result) {
    byte[] bytes = pendingDocumentBytes;
    pendingDocumentBytes = null;
    if (call == null) return;
    if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
      JSObject out = new JSObject();
      out.put("saved", false);
      out.put("cancelled", true);
      call.resolve(out);
      return;
    }
    Uri uri = result.getData().getData();
    if (bytes == null) {
      call.reject("Document data expired");
      return;
    }
    try (OutputStream os = getContext().getContentResolver().openOutputStream(uri)) {
      if (os == null) {
        call.reject("Could not open destination file");
        return;
      }
      os.write(bytes);
      os.flush();
      JSObject out = new JSObject();
      out.put("saved", true);
      out.put("uri", uri.toString());
      call.resolve(out);
    } catch (Exception e) {
      call.reject("Failed to write document: " + e.getMessage());
    }
  }

  /** Writes an OTA web UI bundle to filesDir/iris-ota and switches the Capacitor server base path. */
  @PluginMethod
  public void applyOtaUi(PluginCall call) {
    String uiHash = call.getString("uiHash", "");
    JSObject files = call.getObject("files");
    if (files == null || uiHash.isEmpty()) {
      call.reject("Missing uiHash or files");
      return;
    }
    try {
      java.io.File otaDir = new java.io.File(getContext().getFilesDir(), "iris-ota");
      if (!otaDir.exists() && !otaDir.mkdirs()) {
        call.reject("Could not create OTA directory");
        return;
      }
      java.util.Iterator<String> keys = files.keys();
      while (keys.hasNext()) {
        String rel = keys.next();
        if (rel.contains("..") || rel.startsWith("/")) continue;
        String content = files.getString(rel);
        if (content == null) continue;
        java.io.File target = new java.io.File(otaDir, rel);
        java.io.File parent = target.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        try (java.io.FileOutputStream fos = new java.io.FileOutputStream(target)) {
          fos.write(content.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
      }
      java.io.File hashFile = new java.io.File(otaDir, ".ui-hash");
      try (java.io.FileOutputStream fos = new java.io.FileOutputStream(hashFile)) {
        fos.write(uiHash.getBytes(java.nio.charset.StandardCharsets.UTF_8));
      }
      getBridge().setServerBasePath(otaDir.getAbsolutePath());
      JSObject out = new JSObject();
      out.put("applied", true);
      out.put("uiHash", uiHash);
      call.resolve(out);
    } catch (Exception e) {
      call.reject("Failed to apply OTA UI: " + e.getMessage());
    }
  }

  @PluginMethod
  public void setSecureScreen(PluginCall call) {
    boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
    Activity act = getActivity();
    if (act == null) {
      call.resolve(new JSObject().put("secure", false));
      return;
    }
    act.runOnUiThread(() -> {
      if (enabled) act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
      else act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
      call.resolve(new JSObject().put("secure", enabled));
    });
  }

  @PluginMethod
  public void saveCloudKeys(PluginCall call) {
    JSObject keys = call.getObject("keys");
    try {
      java.util.List<String> saved = CloudVault.saveKeys(getContext(), keys);
      JSArray arr = new JSArray();
      for (String p : saved) arr.put(p);
      call.resolve(new JSObject().put("ok", true).put("count", saved.size()).put("providers", arr));
    } catch (Exception e) {
      call.reject("Failed to store cloud keys securely: " + e.getMessage());
    }
  }

  @PluginMethod
  public void cloudKeyStatus(PluginCall call) {
    try {
      org.json.JSONObject s = CloudVault.status(getContext());
      call.resolve(JSObject.fromJSONObject(s));
    } catch (Exception e) {
      call.resolve(new JSObject().put("count", 0).put("providers", new JSArray()).put("backedBy", "android-keystore"));
    }
  }

  @PluginMethod
  public void clearCloudKeys(PluginCall call) {
    CloudVault.clear(getContext());
    call.resolve(new JSObject().put("ok", true));
  }

  @PluginMethod
  public void cloudDirectChat(PluginCall call) {
    String provider = call.getString("provider", "");
    String model = call.getString("model", "");
    JSArray messages = call.getArray("messages", new JSArray());
    int maxTokens = call.getInt("maxTokens", 2048);
    new Thread(() -> {
      try {
        org.json.JSONObject res = CloudVault.directChat(getContext(), provider, model, messages, maxTokens);
        call.resolve(JSObject.fromJSONObject(res));
      } catch (Exception e) {
        call.reject("Cloud chat failed: " + e.getMessage());
      }
    }).start();
  }

  @PluginMethod
  public void cloudDirectImage(PluginCall call) {
    String provider = call.getString("provider", "");
    String model = call.getString("model", "");
    String prompt = call.getString("prompt", "");
    int width = call.getInt("width", 1024);
    int height = call.getInt("height", 1024);
    new Thread(() -> {
      try {
        org.json.JSONObject res = CloudVault.directImage(getContext(), provider, model, prompt, width, height);
        call.resolve(JSObject.fromJSONObject(res));
      } catch (Exception e) {
        call.reject("Cloud image failed: " + e.getMessage());
      }
    }).start();
  }

  @PluginMethod
  public void cloudCodingRun(PluginCall call) {
    String vendor = call.getString("vendor", "");
    String action = call.getString("action", "launch");
    String repoUrl = call.getString("repoUrl", "");
    String prompt = call.getString("prompt", "");
    String runId = call.getString("runId", "");
    new Thread(() -> {
      try {
        org.json.JSONObject res = CloudVault.cloudCodingRun(getContext(), vendor, action, repoUrl, prompt, runId);
        call.resolve(JSObject.fromJSONObject(res));
      } catch (Exception e) {
        call.reject("Cloud coding call failed: " + e.getMessage());
      }
    }).start();
  }

  private boolean batteryUnrestricted() {
    PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
    return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
  }
}
