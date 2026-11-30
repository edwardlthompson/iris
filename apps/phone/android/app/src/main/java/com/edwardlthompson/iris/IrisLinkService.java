package com.edwardlthompson.iris;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Keeps one authenticated socket to the host alive while the app is in the background.
 *
 * The WebView pauses its JavaScript (and therefore its WebSocket) as soon as the activity
 * stops, so the turn-complete message would never arrive. This foreground service holds its own
 * socket, walks the same rungs as the web app (tunnel, LAN, then the adb loopback), reconnects
 * with backoff, reacts to network changes, and posts the turn notification itself while the
 * activity is not in the foreground.
 */
public class IrisLinkService extends Service {
  static final String TAG = "IrisLink";
  static final String ACTION_START = "com.edwardlthompson.iris.link.START";
  static final String ACTION_STOP = "com.edwardlthompson.iris.link.STOP";
  static final String EXTRA_URLS = "urls";
  static final String EXTRA_TOKEN = "token";
  static final String PREFS = "iris_link";
  static final String CH_LINK = "iris-link";
  static final String CH_TURNS = "iris-turns";
  static final int NOTE_LINK = 7001;
  static final int NOTE_TURN = 7002;
  static final long PAIR_TIMEOUT_MS = 10_000L;
  static final long WATCHDOG_MS = 30_000L;

  private static volatile boolean appForeground = false;
  private static volatile IrisLinkService instance;

  private final Handler handler = new Handler(Looper.getMainLooper());
  private final List<String> urls = new ArrayList<>();
  private OkHttpClient client;
  private WebSocket socket;
  private String token = "";
  private int urlIndex = 0;
  private int failures = 0;
  private int generation = 0;
  private boolean running = false;
  private boolean connected = false;
  private boolean retryPending = false;
  private Network lastNetwork = null;
  private ConnectivityManager.NetworkCallback networkCallback;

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

  static void start(Context context, List<String> urls, String token) {
    Intent intent = new Intent(context, IrisLinkService.class).setAction(ACTION_START);
    intent.putStringArrayListExtra(EXTRA_URLS, new ArrayList<>(urls));
    intent.putExtra(EXTRA_TOKEN, token);
    if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
    else context.startService(intent);
  }

  static void stop(Context context) {
    Intent intent = new Intent(context, IrisLinkService.class).setAction(ACTION_STOP);
    context.startService(intent);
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
      prefs().edit().clear().apply();
      shutdown();
      stopForeground(true);
      stopSelf();
      return START_NOT_STICKY;
    }
    // Remember the running configuration: a start with the same config must not drop a live socket.
    List<String> previousUrls = new ArrayList<>(urls);
    String previousToken = token;
    if (intent != null && ACTION_START.equals(intent.getAction())) {
      List<String> incoming = intent.getStringArrayListExtra(EXTRA_URLS);
      String incomingToken = intent.getStringExtra(EXTRA_TOKEN);
      if (incoming != null && incomingToken != null && !incomingToken.isEmpty()) {
        saveConfig(incoming, incomingToken);
      }
    }
    // A system restart delivers a null intent: fall back to the saved configuration.
    loadConfig();
    if (urls.isEmpty() || token.isEmpty()) {
      stopForeground(true);
      stopSelf();
      return START_NOT_STICKY;
    }
    startAsForeground();
    registerNetworkCallback();
    handler.removeCallbacks(watchdog);
    handler.postDelayed(watchdog, WATCHDOG_MS);
    boolean configChanged = !previousUrls.equals(urls) || !previousToken.equals(token);
    if (!running || configChanged) {
      running = true;
      urlIndex = 0;
      failures = 0;
      retryPending = false;
      handler.removeCallbacks(retryRunnable);
      connect();
    }
    return START_STICKY;
  }

  @Override
  public void onDestroy() {
    shutdown();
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
    retryPending = false;
    handler.removeCallbacks(retryRunnable);
    dropSocket();
  }

  // ---- connection ----------------------------------------------------------------------

  private void dropSocket() {
    generation++;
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
        handler.post(() -> {
          if (gen != generation) return;
          try {
            ws.send(new JSONObject().put("type", "pair").put("token", token).toString());
          } catch (Exception e) {
            abandon(ws);
            return;
          }
          handler.postDelayed(() -> {
            if (gen == generation && !connected) abandon(ws);
          }, PAIR_TIMEOUT_MS);
        });
      }

      @Override
      public void onMessage(WebSocket ws, String text) {
        handler.post(() -> {
          if (gen == generation) handleMessage(text);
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

  /** Android 15+ ends a dataSync foreground service after about six hours a day. End it cleanly. */
  @Override
  public void onTimeout(int startId, int fgsType) {
    shutdown();
    stopForeground(true);
    stopSelf(startId);
  }

  /** The current rung failed: try the next rung now; after a full cycle, back off. */
  private void handleDown() {
    connected = false;
    socket = null;
    if (!running || urls.isEmpty()) return;
    Log.w(TAG, "link down on " + urls.get(urlIndex % urls.size()) + "; trying next rung");
    updateLinkNote("Reconnecting…");
    urlIndex = (urlIndex + 1) % urls.size();
    if (urlIndex == 0) {
      failures++;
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
        String fresh = msg.optString("token", "");
        if (!fresh.isEmpty() && !fresh.equals(token)) {
          token = fresh;
          saveConfig(urls, token);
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
          saveConfig(urls, token);
          Log.i(TAG, "rungs refreshed: " + urls.size());
        }
        updateLinkNote("Connected to host");
        break;
      }
      case "turn_complete": {
        // Always notify: the reply is ready, whether or not the app is open on screen.
        String leg = msg.optString("leg", "");
        String body = msg.optString("text", "");
        notifyTurn("Iris · " + legLabel(leg) + " replied", body.isEmpty() ? "Reply ready" : body);
        break;
      }
      case "tool_approval":
      case "needs_you": {
        // The agent is waiting for an answer from the user.
        String waitText = msg.optString("summary", msg.optString("text", ""));
        notifyTurn("Iris · needs you", waitText.isEmpty() ? "The agent is waiting for you." : waitText);
        break;
      }
      case "approval": {
        notifyTurn("Iris · approval needed", "The agent is waiting for you.");
        break;
      }
      default:
        break;
    }
  }

  /** Same order as the web app: Tailscale, then the tunnel, then LAN, then the adb loopback. 172.31.* is never sent. */
  static List<String> orderedUrls(JSONArray rungs) {
    List<String> tailscale = new ArrayList<>();
    List<String> tunnel = new ArrayList<>();
    List<String> lan = new ArrayList<>();
    List<String> loopback = new ArrayList<>();
    for (int i = 0; i < rungs.length(); i++) {
      JSONObject r = rungs.optJSONObject(i);
      if (r == null) continue;
      String ws = r.optString("ws", "");
      if (!(ws.startsWith("ws://") || ws.startsWith("wss://")) || ws.contains("172.31.")) continue;
      String rung = r.optString("rung", "");
      if (ws.contains("127.0.0.1")) loopback.add(ws);
      else if ("tailscale".equals(rung) || ws.startsWith("ws://100.")) tailscale.add(ws);
      else if ("tunnel".equals(rung) || ws.startsWith("wss://")) tunnel.add(ws);
      else lan.add(ws);
    }
    List<String> out = new ArrayList<>(tailscale);
    out.addAll(tunnel);
    out.addAll(lan);
    out.addAll(loopback);
    return out;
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

  private void saveConfig(List<String> list, String tok) {
    JSONArray arr = new JSONArray();
    for (String u : list) arr.put(u);
    prefs().edit().putString("urls", arr.toString()).putString("token", tok).apply();
  }

  private void loadConfig() {
    urls.clear();
    SharedPreferences p = prefs();
    token = p.getString("token", "");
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
    nm.createNotificationChannel(
        new NotificationChannel(CH_LINK, "Host connection", NotificationManager.IMPORTANCE_LOW));
    nm.createNotificationChannel(
        new NotificationChannel(CH_TURNS, "Turn finished", NotificationManager.IMPORTANCE_HIGH));
  }

  private void startAsForeground() {
    android.app.Notification note = linkBuilder("Connecting to host…").build();
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(NOTE_LINK, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
    } else {
      startForeground(NOTE_LINK, note);
    }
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
    if (!running) return;
    try {
      NotificationManagerCompat.from(this).notify(NOTE_LINK, linkBuilder(text).build());
    } catch (SecurityException ignored) {
      /* the foreground service keeps running without a visible update */
    }
  }

  private void notifyTurn(String title, String body) {
    // The web app shows its own notice while it is in view. Posting here too would show the same reply twice.
    if (appForeground) return;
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
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE);
    try {
      nm.notify("iris-turn", NOTE_TURN, b.build());
    } catch (SecurityException ignored) {
      /* notification permission was revoked */
    }
  }

  private PendingIntent openAppIntent() {
    Intent open = new Intent(this, MainActivity.class);
    open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    return PendingIntent.getActivity(this, 0, open, flags);
  }

  private static String legLabel(String id) {
    switch (id) {
      case "cursor": return "Cursor";
      case "claude": return "Claude Code";
      case "antigravity": return "Antigravity";
      case "codex": return "Codex";
      default: return id.isEmpty() ? "Agent" : id;
    }
  }
}
