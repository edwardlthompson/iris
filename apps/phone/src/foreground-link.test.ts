import { readFileSync } from "node:fs";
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

  it("exposes Disconnect on the ongoing link notification", () => {
    expect(
      methodBody(service, "private NotificationCompat\\.Builder linkBuilder\\(String text\\)"),
    ).toMatch(/addAction\(0, "Disconnect"/);
    expect(service).toMatch(/ACTION_DISCONNECT/);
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
