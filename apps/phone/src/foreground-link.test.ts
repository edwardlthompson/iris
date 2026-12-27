import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const android = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "android",
  "app",
  "src",
  "main",
);
const manifest = readFileSync(join(android, "AndroidManifest.xml"), "utf8");
const service = readFileSync(
  join(android, "java", "com", "edwardlthompson", "iris", "IrisLinkService.java"),
  "utf8",
);
const bootReceiver = readFileSync(
  join(android, "java", "com", "edwardlthompson", "iris", "LinkBootReceiver.java"),
  "utf8",
);

/** The body of the method whose signature matches `signature` (a regex source), found by matching braces. Empty when none. */
function methodBody(source: string, signature: string): string {
  const head = new RegExp(`${signature}\\s*\\{`).exec(source);
  if (!head) return "";
  const start = head.index + head[0].length;
  let depth = 1;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(start, i);
  }
  return "";
}

describe("the link service keeps its foreground type past the six-hour limit", () => {
  it("declares remoteMessaging next to dataSync on the service", () => {
    expect(manifest).toMatch(
      /android:name="\.IrisLinkService"[\s\S]*?android:foregroundServiceType="dataSync\|remoteMessaging"/,
    );
  });

  it("asks for the remoteMessaging foreground permission", () => {
    expect(manifest).toMatch(
      /<uses-permission android:name="android\.permission\.FOREGROUND_SERVICE_REMOTE_MESSAGING" \/>/,
    );
  });

  it("chooses the type by Android version in one place, and starts with it", () => {
    expect(methodBody(service, "static int foregroundTypeFor\\(int sdkInt\\)")).toMatch(
      /FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING/,
    );
    expect(methodBody(service, "private void startAsForeground\\(\\)")).toMatch(
      /foregroundTypeFor\(Build\.VERSION\.SDK_INT\)/,
    );
  });
});

describe("the link service says why it stops, and starts from the last good rung", () => {
  it("logs the time limit before it stops itself, then rearms from saved pairing", () => {
    const body = methodBody(service, "public void onTimeout\\(int startId, int fgsType\\)");
    expect(body).toMatch(/Log\.w\(/);
    expect(body.indexOf("Log.w(")).toBeLessThan(body.indexOf("shutdown()"));
    expect(body).toMatch(/scheduleRearm\(\)/);
  });

  it("puts no one-tap Disconnect on the ongoing link notification (Dec 2026: a stray tap forgot the pairing)", () => {
    expect(
      methodBody(service, "private NotificationCompat\\.Builder linkBuilder\\(String text\\)"),
    ).not.toMatch(/addAction\(/);
    expect(service).not.toMatch(/putBoolean\(KEY_PENDING_UNPAIR, true\)/);
  });

  it("answers a Disconnect left on an older notification without forgetting the pairing", () => {
    const body = methodBody(
      service,
      "public int onStartCommand\\(Intent intent, int flags, int startId\\)",
    );
    const at = body.indexOf("ACTION_DISCONNECT.equals(intent.getAction())");
    expect(at).toBeGreaterThan(-1);
    const branch = body.slice(at, body.indexOf("return", at));
    expect(branch).not.toMatch(/clear\(\)|CloudVault\.clear|KEY_PENDING_UNPAIR|shutdown\(\)/);
  });

  it("does not evict the OkHttp pool while the host socket is connected", () => {
    const body = methodBody(service, "public void onTrimMemory\\(int level\\)");
    expect(body).toMatch(/!connected/);
    expect(body).toMatch(/connectionPool\(\)\.evictAll\(\)/);
  });

  it("remembers the rung it paired on", () => {
    expect(service).toMatch(/putString\("lastGood", urls\.get\(urlIndex % urls\.size\(\)\)\)/);
  });

  it("starts a new configuration from the last good rung, not the top", () => {
    expect(service).toMatch(
      /urlIndex = startIndex\(urls, prefs\(\)\.getString\("lastGood", ""\)\);/,
    );
  });
});

describe("link survives reboot until Disconnect", () => {
  it("registers a boot/update receiver and RECEIVE_BOOT_COMPLETED", () => {
    expect(manifest).toMatch(/android:name="\.LinkBootReceiver"/);
    expect(manifest).toMatch(/android\.intent\.action\.BOOT_COMPLETED/);
    expect(manifest).toMatch(/android\.intent\.action\.MY_PACKAGE_REPLACED/);
    expect(manifest).toMatch(
      /<uses-permission android:name="android\.permission\.RECEIVE_BOOT_COMPLETED" \/>/,
    );
  });

  it("restarts only when pairing prefs are still saved", () => {
    expect(bootReceiver).toMatch(/hasSavedConfig/);
    expect(bootReceiver).toMatch(/restartFromSavedConfig/);
  });
});

describe("the link notice keeps the state it last showed", () => {
  it("starts from Connecting, and a start command repeats the text last shown", () => {
    expect(service).toMatch(/static final String LINK_CONNECTING = "Connecting to host…";/);
    expect(service).toMatch(/private String linkText = LINK_CONNECTING;/);
    const body = methodBody(service, "private void startAsForeground\\(\\)");
    expect(body).toMatch(/linkBuilder\(linkText\)/);
    expect(body).not.toMatch(/Connecting to host/);
  });

  it("records each link text it shows", () => {
    expect(methodBody(service, "private void updateLinkNote\\(String text\\)")).toMatch(
      /linkText = text;/,
    );
  });

  it("goes back to Connecting when the link shuts down", () => {
    expect(methodBody(service, "private void shutdown\\(\\)")).toMatch(
      /linkText = LINK_CONNECTING;/,
    );
  });

  it("shows Connecting while a changed configuration reconnects", () => {
    expect(service).toMatch(/updateLinkNote\(LINK_CONNECTING\);\s*connect\(\);/);
  });
});

describe("the watchdog alarm restarts a stopped link, and Disconnect cancels it", () => {
  const watchdogPath = join(
    android,
    "java",
    "com",
    "edwardlthompson",
    "iris",
    "LinkWatchdogReceiver.java",
  );
  const watchdog = existsSync(watchdogPath) ? readFileSync(watchdogPath, "utf8") : "";
  const startBody = () =>
    methodBody(service, "public int onStartCommand\\(Intent intent, int flags, int startId\\)");

  it("sets an inexact alarm each check, so it needs no exact-alarm permission", () => {
    expect(service).toMatch(/static final long WATCHDOG_ALARM_MS = 10 \* 60_000L;/);
    const body = methodBody(service, "static void armWatchdog\\(Context context\\)");
    expect(body).toMatch(/setAndAllowWhileIdle\(/);
    expect(body).not.toMatch(/setExact/);
  });

  it("uses its own request code, apart from the rearm alarm", () => {
    expect(service).toMatch(/static final int REQ_WATCHDOG = 7102;/);
    expect(service).toMatch(/static final int REQ_REARM = 7101;/);
  });

  it("builds its pending intent as immutable", () => {
    expect(
      methodBody(
        service,
        "private static PendingIntent watchdogIntent\\(Context context, int mode\\)",
      ),
    ).toMatch(/FLAG_IMMUTABLE/);
  });

  it("arms on each accepted start, after the configuration check", () => {
    const body = startBody();
    const check = body.indexOf("if (urls.isEmpty() || token.isEmpty())");
    expect(check).toBeGreaterThan(-1);
    expect(body.search(/(?<![A-Za-z])armWatchdog\(this\);/)).toBeGreaterThan(check);
  });

  it("cancels on Disconnect, before the link stops itself", () => {
    const body = startBody();
    const disarm = body.indexOf("disarmWatchdog(this);");
    expect(disarm).toBeGreaterThan(-1);
    expect(disarm).toBeLessThan(body.indexOf("stopSelf();"));
  });

  it("the receiver ignores other actions, checks pairing, and re-arms before it starts", () => {
    const body = methodBody(watchdog, "public void onReceive\\(Context context, Intent intent\\)");
    expect(body).toMatch(/ACTION_WATCHDOG/);
    const saved = body.indexOf("hasSavedConfig(context)");
    const arm = body.indexOf("armWatchdog(context)");
    expect(saved).toBeGreaterThan(-1);
    expect(arm).toBeGreaterThan(saved);
    expect(body.indexOf("restartFromSavedConfig(context)")).toBeGreaterThan(arm);
  });

  it("skips the start while the service is already running", () => {
    const body = methodBody(watchdog, "public void onReceive\\(Context context, Intent intent\\)");
    expect(body).toMatch(/isRunning\(\)/);
  });

  it("registers the receiver, not exported", () => {
    expect(manifest).toMatch(/android:name="\.LinkWatchdogReceiver"\s+android:exported="false"/);
  });
});
