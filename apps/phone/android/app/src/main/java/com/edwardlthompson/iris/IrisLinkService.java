package com.edwardlthompson.iris;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Keeps one authenticated socket to the host alive while the app is in the background.
 *
 * The WebView pauses its JavaScript (and therefore its WebSocket) as soon as the activity
 * stops, so the turn-complete message would never arrive. This foreground service holds its own
 * socket, walks the same rungs as the web app (LAN, the tunnels, then the adb loopback), reconnects
 * with backoff, reacts to network changes, and posts the turn notification itself while the
 * activity is not in the foreground.
 */
public class IrisLinkService extends Service {
  static final String TAG = "IrisLink";
  static final String ACTION_START = "com.edwardlthompson.iris.link.START";
  static final String ACTION_STOP = "com.edwardlthompson.iris.link.STOP";
  /** Shade action: same as Disconnect in the app — stop the link and clear pairing on next open. */
  static final String ACTION_DISCONNECT = "com.edwardlthompson.iris.link.DISCONNECT";
  /** Notification quick action: Allow or Deny a pending tool approval. */
  static final String ACTION_APPROVAL = "com.edwardlthompson.iris.link.APPROVAL";
  static final String ACTION_TURN_CMD = "com.edwardlthompson.iris.link.TURN_CMD";
  static final String ACTION_WATCHDOG = "com.edwardlthompson.iris.link.WATCHDOG";
  static final String EXTRA_URLS = "urls";
  static final String EXTRA_TOKEN = "token";
  static final String EXTRA_GIST = "gist";
  static final String EXTRA_APPROVAL_ID = "approvalId";
  static final String EXTRA_APPROVAL_DECISION = "approvalDecision";
  static final String EXTRA_TURN_CMD = "turnCmd";
  static final String PREFS = "iris_link";
  /** Set when Disconnect comes from the shade so the WebView can clear iris.deviceToken. */
  static final String KEY_PENDING_UNPAIR = "pending_unpair";
  /** Synced from web localStorage iris.liveTts ("on", "off", or ""). Unset defaults ON for spoken briefings. */
  static final String KEY_BRIEFING_TTS_MODE = "briefing_tts_mode";
  static final String KEY_TTS_CHANNEL = "tts_channel";
  static final String KEY_TTS_VOICE = "tts_voice";
  /** Per-bot JSON map of the last spoken briefing script key, shared between WebView and background service. */
  static final String KEY_SPOKEN_BRIEFINGS = "spoken_briefings";
  private static final Object BRIEFING_LOCK = new Object();
  private static Handler briefingMain;
  private static final Deque<BriefingItem> BRIEFING_QUEUE = new ArrayDeque<>();
  private static IrisSpeaker briefingSpeaker;
  private static boolean briefingSpeaking = false;
  private static PowerManager.WakeLock briefingWakeLock;

  private static Handler briefingHandler() {
    if (briefingMain == null) briefingMain = new Handler(Looper.getMainLooper());
    return briefingMain;
  }

  private static final class BriefingItem {
    final String botId;
    final String key;
    final String text;
    final String channel;
    final String voice;

    BriefingItem(String botId, String key, String text, String channel, String voice) {
      this.botId = botId;
      this.key = key;
      this.text = text;
      this.channel = channel;
      this.voice = voice;
    }
  }
  static final String CH_LINK = "iris-link";
  static final String CH_TURNS = "iris-turns-v2";
  static final String CH_APPROVALS = "iris-approvals";
  static final int NOTE_LINK = 7001;
  static final int NOTE_TURN = 7002;
  static final int NOTE_APPROVAL = 7003;
  static final int REQ_REARM = 7101;
  static final int REQ_WATCHDOG = 7102;
  static final long PAIR_TIMEOUT_MS = 10_000L;
  static final long WATCHDOG_MS = 30_000L;
  /** The watchdog alarm: the link is checked this often while paired, even if the process was stopped. */
  static final long WATCHDOG_ALARM_MS = 10 * 60_000L;
  /** After a dataSync six-hour timeout, try again shortly so the link is not dead until the next open. */
  static final long REARM_AFTER_TIMEOUT_MS = 60_000L;
  /** The link notice before the host has paired. A start command repeats the text last shown, so this is the first one. */
  static final String LINK_CONNECTING = "Connecting to host…";

  private static volatile boolean appForeground = false;
  private static volatile IrisLinkService instance;

  private final Handler handler = new Handler(Looper.getMainLooper());
  private final List<String> urls = new ArrayList<>();
  private OkHttpClient client;
  private WebSocket socket;
  private String token = "";
  /** The session key for the current socket: set once the host's challenge is answered, cleared with the socket. */
  private byte[] sessionKey = null;
  private int urlIndex = 0;
  private int failures = 0;
  private int generation = 0;
  private boolean running = false;
  private boolean connected = false;
  /** The text the link notice shows now. A start command re-posts it, so the notice does not revert while linked. */
  private String linkText = LINK_CONNECTING;
  private boolean retryPending = false;
  private Network lastNetwork = null;
  private ConnectivityManager.NetworkCallback networkCallback;
  /** The secret gist that holds the host's sealed tunnel address, and the state of reading it (maybeRefreshFromGist). */
  private String gist = "";
  private String gistEtag = "";
  private int gistMisses = 0;
  private long gistNextAt = 0L;
  private boolean gistBusy = false;
  /** The newest address applied so far: its timestamp, and the tunnel URL it named ("" once withdrawn). */
  private long addressTs = -1L;
  private String addressUrl = "";

  private final Runnable retryRunnable = () -> {
    retryPending = false;
    connect();
  };

  private final Runnable watchdog = new Runnable() {
    @Override
    public void run() {
      if (running && socket == null && !retryPending) scheduleRetry(0);
      handler.postDelayed(this, WATCHDOG_MS);
    }
  };

  // ---- static API used by the plugin and the activity ----------------------------------

  static void setAppForeground(boolean foreground) {
    appForeground = foreground;
  }

  static boolean isRunning() {
    IrisLinkService s = instance;
    return s != null && s.running;
  }

  static boolean isConnected() {
    IrisLinkService s = instance;
    return s != null && s.connected;
  }

  /** The address the socket is connected on right now, or "" when it is not connected. */
  static String currentUrl() {
    IrisLinkService s = instance;
    if (s == null || !s.connected || s.urls.isEmpty()) return "";
    return s.urls.get(s.urlIndex % s.urls.size());
  }

  static void start(Context context, List<String> urls, String token, String gist) {
    Intent intent = new Intent(context, IrisLinkService.class).setAction(ACTION_START);
    intent.putStringArrayListExtra(EXTRA_URLS, new ArrayList<>(urls));
    intent.putExtra(EXTRA_TOKEN, token);
    intent.putExtra(EXTRA_GIST, gist == null ? "" : gist);
    if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
    else context.startService(intent);
  }

  static void stop(Context context) {
    Intent intent = new Intent(context, IrisLinkService.class).setAction(ACTION_STOP);
    context.startService(intent);
  }

  /** True when urls + token look like a live pairing (not Disconnect'ed). */
  static boolean savedConfigLooksPaired(String token, String urlsJson) {
    return token != null && !token.isEmpty() && urlsJson != null && urlsJson.length() > 2;
  }

  /** True when a paired config is still saved (user has not Disconnect'ed). */
  static boolean hasSavedConfig(Context context) {
    SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    return savedConfigLooksPaired(p.getString("token", ""), p.getString("urls", "[]"));
  }

  /**
   * Restarts the link from saved prefs after boot, an update, or a system timeout.
   * No-op when the user already Disconnect'ed (prefs cleared).
   */
  static void restartFromSavedConfig(Context context) {
    if (!hasSavedConfig(context)) return;
    Intent intent = new Intent(context, IrisLinkService.class).setAction(ACTION_START);
    if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
    else context.startService(intent);
  }

  /**
   * Arms the watchdog alarm for the next check while the link is paired. The alarm is inexact and allowed while idle,
   * so it needs no exact-alarm permission. Unlike the in-process watchdog, it still fires after the process was stopped.
   */
  static void armWatchdog(Context context) {
    if (!hasSavedConfig(context)) return;
    AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
    if (am == null) return;
    PendingIntent pi = watchdogIntent(context, PendingIntent.FLAG_UPDATE_CURRENT);
    try {
      am.setAndAllowWhileIdle(
          AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + WATCHDOG_ALARM_MS, pi);
    } catch (RuntimeException e) {
      Log.w(TAG, "could not arm the watchdog", e);
    }
  }

  /** Cancels the watchdog alarm. Disconnect calls this, so nothing restarts the link afterwards. */
  static void disarmWatchdog(Context context) {
    PendingIntent pi = watchdogIntent(context, PendingIntent.FLAG_NO_CREATE);
    if (pi == null) return;
    AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
    if (am != null) am.cancel(pi);
    pi.cancel();
  }

  private static PendingIntent watchdogIntent(Context context, int mode) {
    Intent intent = new Intent(context, LinkWatchdogReceiver.class).setAction(ACTION_WATCHDOG);
    return PendingIntent.getBroadcast(
        context, REQ_WATCHDOG, intent, mode | PendingIntent.FLAG_IMMUTABLE);
  }

  /**
   * Consumes a shade-Disconnect flag so the WebView can clear {@code iris.deviceToken}.
   * Returns true once, then clears the flag.
   */
  static boolean consumePendingUnpair(Context context) {
    SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    if (!p.getBoolean(KEY_PENDING_UNPAIR, false)) return false;
    p.edit().remove(KEY_PENDING_UNPAIR).apply();
    return true;
  }

  // ---- lifecycle -----------------------------------------------------------------------

  @Override
  public void onCreate() {
    super.onCreate();
    instance = this;
    client = new OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build();
    ensureChannels();
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent != null && ACTION_STOP.equals(intent.getAction())) {
      // The app's own Stop, which is an explicit unpair: forget the saved pairing and stop the link.
      prefs().edit().clear().apply();
      cancelRearm();
      disarmWatchdog(this);
      shutdown();
      stopForeground(true);
      stopSelf();
      return START_NOT_STICKY;
    }
    if (intent != null && ACTION_DISCONNECT.equals(intent.getAction())) {
      // A Disconnect button left on an older notification. It used to forget the pairing, and one stray tap did.
      // It does nothing now: the link keeps running and the pairing is kept.
      if (!running) stopSelf();
      return running ? START_STICKY : START_NOT_STICKY;
    }
    if (intent != null && ACTION_APPROVAL.equals(intent.getAction())) {
      String id = intent.getStringExtra(EXTRA_APPROVAL_ID);
      String decision = intent.getStringExtra(EXTRA_APPROVAL_DECISION);
      // Only dismiss the notice when the decision actually left the phone; otherwise the owner can retry.
      boolean sent = id != null && decision != null && sendApprovalDecision(id, decision);
      if (sent) NotificationManagerCompat.from(this).cancel("iris-approval", NOTE_APPROVAL);
      // Keep the foreground link service running; do not rebuild the socket from a tap.
      return running ? START_STICKY : START_NOT_STICKY;
    }
    if (intent != null && ACTION_TURN_CMD.equals(intent.getAction())) {
      String cmd = intent.getStringExtra(EXTRA_TURN_CMD);
      if (cmd != null && !cmd.isEmpty() && socket != null && sessionKey != null && connected) {
        try {
          JSONObject msg = new JSONObject().put("type", cmd);
          if ("schedule_snooze".equals(cmd)) msg.put("minutes", 60);
          if ("schedule_mute".equals(cmd)) msg.put("muted", true);
          socket.send(ByteString.of(ControlCrypto.seal(sessionKey, msg.toString())));
        } catch (Exception ignored) {
          /* best effort */
        }
      }
      NotificationManagerCompat.from(this).cancel("iris-turn", NOTE_TURN);
      return running ? START_STICKY : START_NOT_STICKY;
    }
    // Remember the running configuration: a start with the same config must not drop a live socket.
    List<String> previousUrls = new ArrayList<>(urls);
    String previousToken = token;
    String previousGist = gist;
    if (intent != null && ACTION_START.equals(intent.getAction())) {
      List<String> incoming = intent.getStringArrayListExtra(EXTRA_URLS);
      String incomingToken = intent.getStringExtra(EXTRA_TOKEN);
      String incomingGist = intent.getStringExtra(EXTRA_GIST);
      if (incoming != null && incomingToken != null && !incomingToken.isEmpty()) {
        // The page sends the gist it knows. An empty one keeps the gist the service already saved.
        String keepGist = incomingGist == null || incomingGist.isEmpty() ? prefs().getString("gist", "") : incomingGist;
        saveConfig(incoming, incomingToken, keepGist);
      }
    }
    // A system restart delivers a null intent: fall back to the saved configuration.
    loadConfig();
    if (!previousGist.equals(gist)) resetGistCheck();
    if (urls.isEmpty() || token.isEmpty()) {
      stopForeground(true);
      stopSelf();
      return START_NOT_STICKY;
    }
    startAsForeground();
    cancelRearm();
    armWatchdog(this);
    registerNetworkCallback();
    handler.removeCallbacks(watchdog);
    handler.postDelayed(watchdog, WATCHDOG_MS);
    boolean configChanged = !previousUrls.equals(urls) || !previousToken.equals(token);
    if (!running || configChanged) {
      running = true;
      urlIndex = startIndex(urls, prefs().getString("lastGood", ""));
      failures = 0;
      retryPending = false;
      handler.removeCallbacks(retryRunnable);
      updateLinkNote(LINK_CONNECTING);
      connect();
    }
    return START_STICKY;
  }

  @Override
  public void onDestroy() {
    shutdown();
    closeBriefingSpeakerIfIdle();
    unregisterNetworkCallback();
    handler.removeCallbacks(watchdog);
    if (instance == this) instance = null;
    super.onDestroy();
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  private void shutdown() {
    running = false;
    connected = false;
    linkText = LINK_CONNECTING;
    retryPending = false;
    handler.removeCallbacks(retryRunnable);
    dropSocket();
  }

  // ---- connection ----------------------------------------------------------------------

  private void dropSocket() {
    generation++;
    sessionKey = null;
    WebSocket old = socket;
    socket = null;
    if (old != null) old.cancel();
  }

  private void connect() {
    if (!running || urls.isEmpty()) return;
    dropSocket();
    final int gen = generation;
    String url = urls.get(urlIndex % urls.size());
    Request request = new Request.Builder().url(url).build();
    socket = client.newWebSocket(request, new WebSocketListener() {
      // OkHttp calls these on its own threads. Every state change is posted to the main handler,
      // so urls, urlIndex and connected are only touched from one thread.
      @Override
      public void onOpen(WebSocket ws, Response response) {
        // The host speaks first, with a challenge. handleText answers it, and the socket must pair in time.
        handler.post(() -> {
          if (gen != generation) return;
          handler.postDelayed(() -> {
            if (gen == generation && !connected) abandon(ws);
          }, PAIR_TIMEOUT_MS);
        });
      }

      @Override
      public void onMessage(WebSocket ws, String text) {
        handler.post(() -> {
          if (gen == generation) handleText(ws, text);
        });
      }

      @Override
      public void onMessage(WebSocket ws, ByteString bytes) {
        handler.post(() -> {
          if (gen == generation) handleSealed(ws, bytes);
        });
      }

      @Override
      public void onFailure(WebSocket ws, Throwable t, Response response) {
        handler.post(() -> {
          if (gen == generation) handleDown();
        });
      }

      @Override
      public void onClosed(WebSocket ws, int code, String reason) {
        handler.post(() -> {
          if (gen == generation) handleDown();
        });
      }
    });
  }

  /**
   * Gives up on a socket that never paired. dropSocket() first bumps the generation, so the
   * onFailure that OkHttp fires for the cancelled socket is ignored and the rung advances once.
   */
  private void abandon(WebSocket ws) {
    if (socket == ws) socket = null;
    dropSocket();
    ws.cancel();
    handleDown();
  }

  /**
   * Android 14 and below end a dataSync service after six hours in a day. Prefs stay so we can rearm;
   * Android 15+ uses remoteMessaging and should not hit this path.
   */
  @Override
  public void onTimeout(int startId, int fgsType) {
    Log.w(
        TAG,
        "foreground-service time limit reached (type "
            + fgsType
            + "); scheduling rearm while pairing is still saved");
    shutdown();
    stopForeground(true);
    scheduleRearm();
    stopSelf(startId);
  }

  private void scheduleRearm() {
    if (!hasSavedConfig(this)) return;
    AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
    if (am == null) return;
    Intent intent = new Intent(this, IrisLinkService.class).setAction(ACTION_START);
    int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    PendingIntent pi = PendingIntent.getService(this, REQ_REARM, intent, flags);
    long at = SystemClock.elapsedRealtime() + REARM_AFTER_TIMEOUT_MS;
    try {
      am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
      Log.i(TAG, "rearm scheduled in " + (REARM_AFTER_TIMEOUT_MS / 1000) + "s");
    } catch (RuntimeException e) {
      Log.w(TAG, "could not schedule rearm", e);
    }
  }

  private void cancelRearm() {
    AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
    if (am == null) return;
    Intent intent = new Intent(this, IrisLinkService.class).setAction(ACTION_START);
    int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    PendingIntent pi = PendingIntent.getService(this, REQ_REARM, intent, flags);
    am.cancel(pi);
  }

  /**
   * The current rung failed: try the next rung now. After a full cycle, read the gist for a tunnel that moved, then
   * back off.
   */
  private void handleDown() {
    connected = false;
    socket = null;
    if (!running || urls.isEmpty()) return;
    Log.w(TAG, "link down on " + urls.get(urlIndex % urls.size()) + "; trying next rung");
    updateLinkNote("Reconnecting…");
    urlIndex = (urlIndex + 1) % urls.size();
    if (urlIndex == 0) {
      failures++;
      maybeRefreshFromGist();
      scheduleRetry(Math.min(30_000L, 1_000L << Math.min(failures, 5)));
    } else {
      connect();
    }
  }

  private void scheduleRetry(long delayMs) {
    if (!running || retryPending) return;
    retryPending = true;
    handler.postDelayed(retryRunnable, delayMs);
  }

  /** A new default network: retry from the first rung right away. */
  private void resetAndConnect() {
    if (!running) return;
    handler.removeCallbacks(retryRunnable);
    retryPending = false;
    urlIndex = 0;
    failures = 0;
    connect();
  }

  /**
   * Reads the host's sealed address from the gist on its own thread: one read at a time, and no sooner than the
   * backoff allows. It runs once per full cycle of rungs, so a tunnel that moved is found without the page.
   */
  private void maybeRefreshFromGist() {
    if (gist.isEmpty() || token.isEmpty() || gistBusy) return;
    if (SystemClock.elapsedRealtime() < gistNextAt) return;
    gistBusy = true;
    final String checkedGist = gist;
    final String checkedToken = token;
    final String etag = gistEtag;
    new Thread(() -> {
      RemoteAddress.Result result = RemoteAddress.fetch(client, checkedGist, checkedToken, etag);
      handler.post(() -> applyGistResult(result, checkedGist, checkedToken));
    }, "iris-gist").start();
  }

  /**
   * Applies one gist read on the handler thread. A read for a configuration that has since changed is dropped. A newer
   * address that moves the rungs reconnects from the top; anything else backs off before the next read.
   */
  private void applyGistResult(RemoteAddress.Result result, String checkedGist, String checkedToken) {
    gistBusy = false;
    if (!running || !checkedGist.equals(gist) || !checkedToken.equals(token)) return;
    if (result.etag != null && !result.etag.isEmpty()) gistEtag = result.etag;
    RemoteAddress.Outcome out = RemoteAddress.apply(urls, addressTs, addressUrl, result);
    addressTs = out.ts;
    addressUrl = out.url;
    prefs().edit().putLong("addressTs", addressTs).putString("addressUrl", addressUrl).apply();
    if (out.changed) {
      urls.clear();
      urls.addAll(out.urls);
      saveConfig(urls, token, gist);
      Log.i(TAG, "gist address changed: " + urls.size() + " rungs");
      gistMisses = 0;
      gistNextAt = 0L;
      resetAndConnect();
      return;
    }
    gistNextAt = SystemClock.elapsedRealtime() + RemoteAddress.delayMs(gistMisses);
    gistMisses++;
  }

  /** A different gist starts its own backoff, from the first read. */
  private void resetGistCheck() {
    gistEtag = "";
    gistMisses = 0;
    gistNextAt = 0L;
  }

  /**
   * Plain text is the handshake only: the challenge, and a refusal. Once the challenge is answered, the host's messages
   * are sealed, so plain text after that is not from the host and is ignored.
   */
  private void handleText(WebSocket ws, String text) {
    JSONObject msg;
    try {
      msg = new JSONObject(text);
    } catch (Exception e) {
      return;
    }
    String type = msg.optString("type", "");
    if ("challenge".equals(type)) {
      if (sessionKey == null) answerChallenge(ws, msg.optString("nonce", ""));
    } else if ("error".equals(type)) {
      Log.w(TAG, "host refused the pairing: " + msg.optString("reason", "unknown"));
      abandon(ws);
    } else {
      Log.w(TAG, "plain " + type + " ignored: the session is sealed");
    }
  }

  /** Keys the session from the token and the host's nonce, and answers with a proof. The token itself is never sent. */
  private void answerChallenge(WebSocket ws, String nonceHex) {
    try {
      sessionKey = ControlCrypto.sessionKey(token, nonceHex);
      ws.send(new JSONObject().put("type", "pair").put("proof", ControlCrypto.proofFor(token, nonceHex)).toString());
    } catch (Exception e) {
      Log.w(TAG, "bad challenge from the host");
      abandon(ws);
    }
  }

  /** A sealed frame opens only under the session key, so whoever sent it holds the token. Anything else drops the socket. */
  private void handleSealed(WebSocket ws, ByteString bytes) {
    if (sessionKey == null) {
      abandon(ws);
      return;
    }
    String text;
    try {
      text = ControlCrypto.open(sessionKey, bytes.toByteArray());
    } catch (Exception e) {
      Log.w(TAG, "a sealed frame did not open; dropping the socket");
      abandon(ws);
      return;
    }
    handleMessage(text);
  }

  private void handleMessage(String text) {
    JSONObject msg;
    try {
      msg = new JSONObject(text);
    } catch (Exception e) {
      return;
    }
    String type = msg.optString("type", "");
    if (!"paired".equals(type) && !"status".equals(type) && !"chat".equals(type) && !"changes".equals(type)) {
      Log.i(TAG, "message " + type + " foreground=" + appForeground);
    }
    switch (type) {
      case "paired": {
        connected = true;
        failures = 0;
        Log.i(TAG, "paired on " + urls.get(urlIndex % urls.size()));
        prefs().edit().putString("lastGood", urls.get(urlIndex % urls.size())).apply();
        String fresh = msg.optString("token", "");
        if (!fresh.isEmpty() && !fresh.equals(token)) {
          token = fresh;
          saveConfig(urls, token, gist);
        }
        // The host names the gist that holds this phone's sealed tunnel address. A null there means it has none yet.
        JSONObject remote = msg.optJSONObject("remote");
        String freshGist = remote == null || remote.isNull("gist") ? "" : remote.optString("gist", "");
        if (!freshGist.isEmpty() && !freshGist.equals(gist)) {
          gist = freshGist;
          resetGistCheck();
          saveConfig(urls, token, gist);
        }
        // The host's current rungs replace the saved ones, so a changed tunnel URL is picked up.
        JSONArray rungs = msg.optJSONArray("rungs");
        List<String> next = rungs == null ? new ArrayList<>() : orderedUrls(rungs);
        if (!next.isEmpty() && !next.equals(urls)) {
          // Stay on the rung we are connected to, so currentUrl() and the next retry still point at it.
          String current = urls.isEmpty() ? "" : urls.get(urlIndex % urls.size());
          urls.clear();
          urls.addAll(next);
          urlIndex = Math.max(0, next.indexOf(current));
          saveConfig(urls, token, gist);
          Log.i(TAG, "rungs refreshed: " + urls.size());
        }
        updateLinkNote("Connected to host");
        break;
      }
      case "turn_start": {
        // STR-10 / AL-1: lock-screen status line shows only that Iris is working — never task or reply text.
        updateLinkNote("Working…");
        break;
      }
      case "ready_for_instructions": {
        // S93-06 (clean-room): distinct ready state once idle, no prompt/reply text.
        updateLinkNote("Ready for instructions");
        if (!appForeground) {
          notifyTurn("Iris · ready", "Ready for your next instruction.", false);
        }
        break;
      }
      case "briefing_speech": {
        String botId = msg.optString("botId", "briefing");
        String speechText = msg.optString("text", "").trim();
        long at = msg.optLong("at", 0L);
        String key = msg.optString("key", "");
        if (key.isEmpty() && !speechText.isEmpty()) {
          key = botId + ":" + at + ":" + speechText.substring(0, Math.min(80, speechText.length()));
        }
        SharedPreferences p = prefs();
        String out = speakBriefingIfUnseen(
            this,
            botId,
            key,
            speechText,
            p.getString(KEY_TTS_CHANNEL, "media"),
            p.getString(KEY_TTS_VOICE, ""));
        Log.i(TAG, "briefing_speech result=" + out + " bot=" + botId + " fg=" + appForeground);
        break;
      }
      case "turn_complete": {
        // Always notify on Android (even when the app is open), because WebView cannot post shade popups.
        pulseWakeLock();
        updateLinkNote("Connected to host");
        String leg = msg.optString("leg", "");
        // Lock-screen rule: the reply text never leaves the host notice; show only "<model> replied".
        String model = msg.optString("model", "");
        String who = model.isEmpty() ? legLabel(leg) : model;
        boolean isSchedule = "schedule".equals(leg);
        String titleName = (isSchedule && !model.isEmpty()) ? model : legLabel(leg);
        notifyTurn("Iris · " + titleName + " replied", who + " replied", isSchedule);
        break;
      }
      case "bot_unread": {
        // Failed bot runs emit bot_unread without turn_complete; notify for failures too.
        String title = msg.optString("title", "");
        if (title.contains("(failed)")) {
          pulseWakeLock();
          notifyTurn(title, "Bot run failed — tap to inspect", false);
        }
        break;
      }
      case "ci_finished": {
        // A watched branch's CI run ended. One line: the branch and the result. No log text reaches the lock screen.
        pulseWakeLock();
        String conclusion = msg.optString("conclusion", "");
        String result = "success".equals(conclusion)
            ? "passed"
            : "failure".equals(conclusion) ? "failed" : "finished";
        String branch = msg.optString("branch", "");
        String runTitle = msg.optString("title", "");
        notifyTurn(
            "Iris · CI " + result + (branch.isEmpty() ? "" : " on " + branch),
            runTitle.isEmpty() ? "A CI run ended." : runTitle,
            false);
        break;
      }
      case "tool_approval":
      case "needs_you": {
        // The agent is waiting for an answer from the user (AL-1: no task text on lock screen).
        pulseWakeLock();
        updateLinkNote("Waiting for you");
        String waitText = msg.optString("summary", msg.optString("text", ""));
        String id = msg.optString("id", "");
        notifyApproval(
            "Iris · needs you",
            waitText.isEmpty() ? "The agent is waiting for you." : waitText,
            id);
        break;
      }
      case "approval": {
        updateLinkNote("Waiting for you");
        notifyApproval("Iris · approval needed", "The agent is waiting for you.", msg.optString("id", ""));
        break;
      }
      default:
        break;
    }
  }

  /**
   * The foreground type for this Android version. Android 15 and later end dataSync and mediaProcessing after six
   * hours in a day; remoteMessaging is not limited that way, so from Android 15 the link uses it. Before Android 10
   * no type is passed.
   */
  static int foregroundTypeFor(int sdkInt) {
    if (sdkInt >= 35) return ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING;
    if (sdkInt >= 29) return ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
    return 0;
  }

  /** The rung a new configuration starts from: the one that paired last, while the host still offers it; else the top. */
  static int startIndex(List<String> urls, String lastGood) {
    int at = lastGood == null || lastGood.isEmpty() ? -1 : urls.indexOf(lastGood);
    return at < 0 ? 0 : at;
  }

  /** The host's rungs as the phone tries them. See {@link #orderRungs}. */
  static List<String> orderedUrls(JSONArray rungs) {
    List<String[]> list = new ArrayList<>();
    for (int i = 0; i < rungs.length(); i++) {
      JSONObject r = rungs.optJSONObject(i);
      if (r == null) continue;
      list.add(new String[] {r.optString("rung", ""), r.optString("ws", "")});
    }
    return orderRungs(list);
  }

  /**
   * The order the phone tries rungs in, the same as rung-order.js: LAN first, then the tunnels (Cloudflare, then a
   * legacy "tunnel", then a custom one), then the adb loopback. Each entry is {rung, ws}. 172.31.* is never used, and a
   * former Tailscale rung is an ordinary LAN address.
   */
  static List<String> orderRungs(List<String[]> rungs) {
    List<String> lan = new ArrayList<>();
    List<String[]> tunnel = new ArrayList<>();
    List<String> loopback = new ArrayList<>();
    for (String[] r : rungs) {
      String rung = r[0];
      String ws = r[1];
      if (!(ws.startsWith("ws://") || ws.startsWith("wss://")) || ws.contains("172.31.")) continue;
      if (ws.contains("127.0.0.1")) loopback.add(ws);
      else if (isTunnelRung(rung, ws)) tunnel.add(r);
      else lan.add(ws);
    }
    tunnel.sort(Comparator.comparingInt(r -> tunnelRank(r[0])));
    List<String> out = new ArrayList<>(lan);
    for (String[] r : tunnel) out.add(r[1]);
    out.addAll(loopback);
    return out;
  }

  private static boolean isTunnelRung(String rung, String ws) {
    return "cf-tunnel".equals(rung)
        || "custom-tunnel".equals(rung)
        || "tunnel".equals(rung)
        || ws.startsWith("wss://");
  }

  private static int tunnelRank(String rung) {
    if ("cf-tunnel".equals(rung)) return 0;
    if ("tunnel".equals(rung)) return 1;
    if ("custom-tunnel".equals(rung)) return 2;
    return 3;
  }

  // ---- network -------------------------------------------------------------------------

  private void registerNetworkCallback() {
    if (networkCallback != null) return;
    ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
    if (cm == null) return;
    networkCallback = new ConnectivityManager.NetworkCallback() {
      @Override
      public void onAvailable(Network network) {
        handler.post(() -> {
          if (!running) return;
          if (network.equals(lastNetwork) && connected) return;
          lastNetwork = network;
          resetAndConnect();
        });
      }

      @Override
      public void onLost(Network network) {
        handler.post(() -> {
          if (!running || !network.equals(lastNetwork)) return;
          lastNetwork = null;
          connected = false;
          dropSocket();
          updateLinkNote("Waiting for network…");
          scheduleRetry(1_000L);
        });
      }
    };
    try {
      cm.registerDefaultNetworkCallback(networkCallback);
    } catch (RuntimeException e) {
      networkCallback = null;
    }
  }

  private void unregisterNetworkCallback() {
    if (networkCallback == null) return;
    ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
    try {
      if (cm != null) cm.unregisterNetworkCallback(networkCallback);
    } catch (RuntimeException ignored) {
      /* already unregistered */
    }
    networkCallback = null;
  }

  // ---- config persistence --------------------------------------------------------------

  private SharedPreferences prefs() {
    return getSharedPreferences(PREFS, Context.MODE_PRIVATE);
  }

  private void saveConfig(List<String> list, String tok, String gistId) {
    JSONArray arr = new JSONArray();
    for (String u : list) arr.put(u);
    prefs().edit().putString("urls", arr.toString()).putString("token", tok).putString("gist", gistId).apply();
  }

  private void loadConfig() {
    urls.clear();
    SharedPreferences p = prefs();
    token = p.getString("token", "");
    gist = p.getString("gist", "");
    addressTs = p.getLong("addressTs", -1L);
    addressUrl = p.getString("addressUrl", "");
    try {
      JSONArray arr = new JSONArray(p.getString("urls", "[]"));
      for (int i = 0; i < arr.length(); i++) {
        String u = arr.optString(i, "");
        if (!u.isEmpty()) urls.add(u);
      }
    } catch (Exception ignored) {
      /* corrupt saved config is treated as empty */
    }
  }

  // ---- notifications -------------------------------------------------------------------

  private void ensureChannels() {
    if (Build.VERSION.SDK_INT < 26) return;
    NotificationManager nm = getSystemService(NotificationManager.class);
    if (nm == null) return;
    nm.deleteNotificationChannel("iris-turns");
    nm.createNotificationChannel(
        new NotificationChannel(CH_LINK, "Host connection", NotificationManager.IMPORTANCE_LOW));
    NotificationChannel turns =
        new NotificationChannel(CH_TURNS, "Turn finished", NotificationManager.IMPORTANCE_HIGH);
    turns.enableVibration(true);
    turns.setVibrationPattern(new long[] {0, 150, 80, 150});
    nm.createNotificationChannel(turns);
    NotificationChannel approvals =
        new NotificationChannel(CH_APPROVALS, "Approvals", NotificationManager.IMPORTANCE_HIGH);
    approvals.enableVibration(true);
    approvals.setVibrationPattern(new long[] {0, 120, 80, 120});
    nm.createNotificationChannel(approvals);
  }

  private void startAsForeground() {
    android.app.Notification note = linkBuilder(linkText).build();
    int type = foregroundTypeFor(Build.VERSION.SDK_INT);
    if (type == 0) startForeground(NOTE_LINK, note);
    else startForeground(NOTE_LINK, note, type);
  }

  private NotificationCompat.Builder linkBuilder(String text) {
    return new NotificationCompat.Builder(this, CH_LINK)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle("Iris")
        .setContentText(text)
        .setContentIntent(openAppIntent())
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE);
  }

  private void updateLinkNote(String text) {
    linkText = text;
    if (!running) return;
    try {
      NotificationManagerCompat.from(this).notify(NOTE_LINK, linkBuilder(text).build());
    } catch (SecurityException ignored) {
      /* the foreground service keeps running without a visible update */
    }
  }

  private void pulseWakeLock() {
    try {
      PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
      if (pm == null) return;
      PowerManager.WakeLock wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, TAG + ":Pulse");
      wl.setReferenceCounted(false);
      wl.acquire(15_000L);
    } catch (RuntimeException ignored) {
      /* best effort */
    }
  }

  private boolean isScreenInteractiveAndUnlocked() {
    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
    if (pm != null && !pm.isInteractive()) return false;
    KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
    return km == null || !km.isKeyguardLocked();
  }

  private void notifyTurn(String title, String body, boolean isSchedule) {
    NotificationManagerCompat nm = NotificationManagerCompat.from(this);
    Log.i(TAG, "notify " + title + " enabled=" + nm.areNotificationsEnabled());
    if (!nm.areNotificationsEnabled()) return;
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CH_TURNS)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
        .setContentIntent(openAppIntent())
        .setAutoCancel(true)
        .setDefaults(NotificationCompat.DEFAULT_ALL)
        .setCategory(NotificationCompat.CATEGORY_MESSAGE)
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE);
    if (isSchedule) {
      b.addAction(0, "Run now", turnCmdIntent("schedule_run_now", 21))
          .addAction(0, "Snooze 1h", turnCmdIntent("schedule_snooze", 22))
          .addAction(0, "Mute", turnCmdIntent("schedule_mute", 23));
    }
    try {
      nm.notify("iris-turn", NOTE_TURN, b.build());
    } catch (SecurityException ignored) {
      /* notification permission was revoked */
    }
  }

  /**
   * Allow/Deny prompt: always vibrate, and post a high-priority notice with quick actions. The shade actions work
   * even when the WebView is paused, because this service holds the sealed socket.
   */
  private void notifyApproval(String title, String body, String approvalId) {
    vibrateAttention();
    NotificationManagerCompat nm = NotificationManagerCompat.from(this);
    Log.i(TAG, "notify approval " + title + " enabled=" + nm.areNotificationsEnabled());
    if (!nm.areNotificationsEnabled()) return;
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CH_APPROVALS)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
        .setContentIntent(openAppIntent())
        .setAutoCancel(true)
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setCategory(NotificationCompat.CATEGORY_ALARM)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setVibrate(new long[] {0, 120, 80, 120});
    if (approvalId != null && !approvalId.isEmpty()) {
      b.addAction(0, "Allow", approvalActionIntent(approvalId, "Allow", 11));
      b.addAction(0, "Deny", approvalActionIntent(approvalId, "Deny", 12));
    }
    try {
      nm.notify("iris-approval", NOTE_APPROVAL, b.build());
    } catch (SecurityException ignored) {
      /* notification permission was revoked */
    }
  }

  private PendingIntent approvalActionIntent(String id, String decision, int requestCode) {
    Intent intent = new Intent(this, IrisLinkService.class).setAction(ACTION_APPROVAL);
    intent.putExtra(EXTRA_APPROVAL_ID, id);
    intent.putExtra(EXTRA_APPROVAL_DECISION, decision);
    int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    return PendingIntent.getService(this, requestCode, intent, flags);
  }

  private PendingIntent turnCmdIntent(String cmd, int requestCode) {
    Intent intent = new Intent(this, IrisLinkService.class).setAction(ACTION_TURN_CMD);
    intent.putExtra(EXTRA_TURN_CMD, cmd);
    int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    return PendingIntent.getService(this, requestCode, intent, flags);
  }

  private void vibrateAttention() {
    try {
      Vibrator vibrator;
      if (Build.VERSION.SDK_INT >= 31) {
        VibratorManager vm = (VibratorManager) getSystemService(VIBRATOR_MANAGER_SERVICE);
        vibrator = vm == null ? null : vm.getDefaultVibrator();
      } else {
        vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
      }
      if (vibrator == null || !vibrator.hasVibrator()) return;
      if (Build.VERSION.SDK_INT >= 26) {
        vibrator.vibrate(VibrationEffect.createWaveform(new long[] {0, 120, 80, 120}, -1));
      } else {
        vibrator.vibrate(new long[] {0, 120, 80, 120}, -1);
      }
    } catch (RuntimeException ignored) {
      /* no vibrator permission or device */
    }
  }

  /** Seals an approval decision on the link socket so the host can settle the waiter without opening the app. */
  private boolean sendApprovalDecision(String id, String decision) {
    WebSocket ws = socket;
    byte[] key = sessionKey;
    if (ws == null || key == null || !connected) {
      Log.w(TAG, "approval tap dropped: not connected");
      return false;
    }
    try {
      JSONObject msg = new JSONObject().put("type", "approval").put("id", id).put("decision", decision);
      byte[] sealed = ControlCrypto.seal(key, msg.toString());
      boolean ok = ws.send(ByteString.of(sealed));
      if (ok) Log.i(TAG, "approval " + decision + " sent for " + id);
      else Log.w(TAG, "approval send failed for " + id);
      return ok;
    } catch (Exception e) {
      Log.w(TAG, "could not seal approval decision", e);
      return false;
    }
  }

  private PendingIntent openAppIntent() {
    Intent open = new Intent(this, MainActivity.class);
    open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    return PendingIntent.getActivity(this, 0, open, flags);
  }

  @Override
  public void onTrimMemory(int level) {
    super.onTrimMemory(level);
    // Evicting the pool while paired flaps the host socket. Only clear idle connections when disconnected.
    if (level >= TRIM_MEMORY_UI_HIDDEN && client != null && !connected) {
      client.connectionPool().evictAll();
    }
  }

  static boolean briefingTtsAllowed(String mode) {
    return !"off".equals(mode == null ? "" : mode.trim());
  }

  static Map<String, String> parseBriefingSeenMap(String json) {
    Map<String, String> out = new LinkedHashMap<>();
    if (json == null) return out;
    int i = 0;
    int n = json.length();
    while (i < n) {
      int k1 = json.indexOf('"', i);
      if (k1 < 0) break;
      StringBuilder kb = new StringBuilder();
      int kEnd = readJsonString(json, k1 + 1, kb);
      if (kEnd < 0) break;
      int colon = json.indexOf(':', kEnd);
      if (colon < 0) break;
      int v1 = json.indexOf('"', colon + 1);
      if (v1 < 0) break;
      StringBuilder vb = new StringBuilder();
      int vEnd = readJsonString(json, v1 + 1, vb);
      if (vEnd < 0) break;
      out.put(kb.toString(), vb.toString());
      i = vEnd;
    }
    return out;
  }

  private static int readJsonString(String s, int start, StringBuilder out) {
    int i = start;
    int n = s.length();
    while (i < n) {
      char c = s.charAt(i++);
      if (c == '\\' && i < n) {
        char esc = s.charAt(i++);
        if (esc == 'n') out.append('\n');
        else if (esc == 'r') out.append('\r');
        else if (esc == 't') out.append('\t');
        else out.append(esc);
      } else if (c == '"') {
        return i;
      } else {
        out.append(c);
      }
    }
    return -1;
  }

  private static String escapeJson(String s) {
    StringBuilder out = new StringBuilder();
    for (int i = 0; i < s.length(); i++) {
      char c = s.charAt(i);
      if (c == '\\' || c == '"') out.append('\\').append(c);
      else if (c == '\n') out.append("\\n");
      else if (c == '\r') out.append("\\r");
      else if (c == '\t') out.append("\\t");
      else out.append(c);
    }
    return out.toString();
  }

  static String formatBriefingSeenMap(Map<String, String> map) {
    StringBuilder sb = new StringBuilder("{");
    boolean first = true;
    for (Map.Entry<String, String> e : map.entrySet()) {
      if (!first) sb.append(',');
      first = false;
      sb.append('"').append(escapeJson(e.getKey())).append("\":\"").append(escapeJson(e.getValue())).append('"');
    }
    return sb.append('}').toString();
  }

  static boolean isBriefingAlreadySpoken(String json, String botId, String key) {
    if (key == null || key.isEmpty()) return true;
    String id = (botId == null || botId.isEmpty()) ? "default" : botId;
    return key.equals(parseBriefingSeenMap(json).get(id));
  }

  static String mergeBriefingSeen(String json, String botId, String key) {
    String id = (botId == null || botId.isEmpty()) ? "default" : botId;
    Map<String, String> map = parseBriefingSeenMap(json);
    map.put(id, key == null ? "" : key);
    return formatBriefingSeenMap(map);
  }

  static String removeBriefingSeenIfMatch(String json, String botId, String key) {
    String id = (botId == null || botId.isEmpty()) ? "default" : botId;
    Map<String, String> map = parseBriefingSeenMap(json);
    if (key != null && key.equals(map.get(id))) map.remove(id);
    return formatBriefingSeenMap(map);
  }

  static void setBriefingTtsPrefs(Context context, String mode, String channel, String voice) {
    SharedPreferences.Editor ed = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
    if (mode != null) ed.putString(KEY_BRIEFING_TTS_MODE, mode.trim());
    if (channel != null && !channel.trim().isEmpty()) ed.putString(KEY_TTS_CHANNEL, channel.trim());
    if (voice != null) ed.putString(KEY_TTS_VOICE, voice);
    ed.apply();
  }

  static String spokenBriefingsJson(Context context) {
    return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_SPOKEN_BRIEFINGS, "{}");
  }

  /**
   * Queues and speaks a briefing script once across both background link events and foreground app opens.
   * Returns "queued" or a skip reason ("empty", "read_aloud_off", "already_spoken").
   */
  static String speakBriefingIfUnseen(
      Context context, String botId, String key, String text, String channel, String voice) {
    String clean = text == null ? "" : text.trim();
    if (clean.isEmpty()) return "empty";
    Context appCtx = context.getApplicationContext();
    SharedPreferences p = appCtx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    if (!briefingTtsAllowed(p.getString(KEY_BRIEFING_TTS_MODE, ""))) {
      Log.i(TAG, "briefing_speech skip reason=read_aloud_off bot=" + botId);
      return "read_aloud_off";
    }
    String safeBot = (botId == null || botId.isEmpty()) ? "default" : botId;
    String safeKey = (key == null || key.isEmpty())
        ? safeBot + "::" + clean.substring(0, Math.min(80, clean.length()))
        : key;
    synchronized (BRIEFING_LOCK) {
      String existing = p.getString(KEY_SPOKEN_BRIEFINGS, "{}");
      if (isBriefingAlreadySpoken(existing, safeBot, safeKey)) {
        Log.i(TAG, "briefing_speech skip reason=already_spoken bot=" + safeBot + " key=" + safeKey);
        return "already_spoken";
      }
      p.edit().putString(KEY_SPOKEN_BRIEFINGS, mergeBriefingSeen(existing, safeBot, safeKey)).commit();
    }
    String safeChannel = (channel == null || channel.trim().isEmpty())
        ? p.getString(KEY_TTS_CHANNEL, "media")
        : channel.trim();
    String safeVoice = voice == null ? p.getString(KEY_TTS_VOICE, "") : voice;
    BriefingItem item = new BriefingItem(safeBot, safeKey, clean, safeChannel, safeVoice);
    briefingHandler().post(() -> {
      BRIEFING_QUEUE.addLast(item);
      drainBriefingQueue(appCtx);
    });
    return "queued";
  }

  private static void acquireBriefingWakeLock(Context appCtx) {
    try {
      if (briefingWakeLock == null) {
        PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
        if (pm == null) return;
        briefingWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, TAG + ":BriefingSpeech");
        briefingWakeLock.setReferenceCounted(false);
      }
      briefingWakeLock.acquire(60_000L);
    } catch (RuntimeException ignored) {
      /* best effort */
    }
  }

  private static void releaseBriefingWakeLock() {
    try {
      if (briefingWakeLock != null && briefingWakeLock.isHeld()) briefingWakeLock.release();
    } catch (RuntimeException ignored) {
      /* already released */
    }
  }

  private static void closeBriefingSpeakerIfIdle() {
    briefingHandler().post(() -> {
      if (!briefingSpeaking && BRIEFING_QUEUE.isEmpty() && briefingSpeaker != null) {
        briefingSpeaker.close();
        briefingSpeaker = null;
        releaseBriefingWakeLock();
      }
    });
  }

  private static void drainBriefingQueue(Context appCtx) {
    if (briefingSpeaking) return;
    BriefingItem item = BRIEFING_QUEUE.pollFirst();
    if (item == null) {
      releaseBriefingWakeLock();
      return;
    }
    briefingSpeaking = true;
    acquireBriefingWakeLock(appCtx);
    if (briefingSpeaker == null) briefingSpeaker = new IrisSpeaker(appCtx);
    int vol = -1;
    int max = -1;
    try {
      AudioManager am = (AudioManager) appCtx.getSystemService(Context.AUDIO_SERVICE);
      if (am != null) {
        int stream = "alarm".equals(item.channel)
            ? AudioManager.STREAM_ALARM
            : "notification".equals(item.channel)
                ? AudioManager.STREAM_NOTIFICATION
                : AudioManager.STREAM_MUSIC;
        vol = am.getStreamVolume(stream);
        max = am.getStreamMaxVolume(stream);
      }
    } catch (RuntimeException ignored) {
      /* diagnostics only */
    }
    Log.i(
        TAG,
        "briefing_speech queue bot=" + item.botId
            + " key=" + item.key
            + " chars=" + item.text.length()
            + " channel=" + item.channel
            + " vol=" + vol + "/" + max
            + " fg=" + appForeground);
    briefingSpeaker.speak(
        item.text,
        item.channel,
        item.voice,
        1.0f,
        () -> Log.i(TAG, "briefing_speech start bot=" + item.botId + " key=" + item.key),
        error -> {
          Log.i(
              TAG,
              "briefing_speech finish bot=" + item.botId
                  + " key=" + item.key
                  + " err=" + (error == null ? "ok" : error));
          if (error != null && !"stopped".equals(error)) {
            synchronized (BRIEFING_LOCK) {
              SharedPreferences p = appCtx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
              String existing = p.getString(KEY_SPOKEN_BRIEFINGS, "{}");
              p.edit()
                  .putString(KEY_SPOKEN_BRIEFINGS, removeBriefingSeenIfMatch(existing, item.botId, item.key))
                  .commit();
            }
          }
          briefingSpeaking = false;
          drainBriefingQueue(appCtx);
        });
  }

  private static String legLabel(String id) {
    switch (id) {
      case "cursor": return "Grok Build";
      case "claude": return "Claude Code";
      case "antigravity": return "Antigravity";
      case "codex": return "Codex";
      case "schedule": return "Schedule";
      default: return id.isEmpty() ? "Agent" : id;
    }
  }
}
