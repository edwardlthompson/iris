import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const phone = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = readFileSync(
  join(phone, "android", "app", "src", "main", "AndroidManifest.xml"),
  "utf8",
);

describe("Android manifest for dictation", () => {
  it("asks for the microphone", () => {
    expect(manifest).toContain('android:name="android.permission.RECORD_AUDIO"');
  });

  it("declares the speech recognition service, so Android 11+ shows it to SpeechRecognizer", () => {
    // Without this <queries> entry, isRecognitionAvailable() is false and Dictate cannot start.
    const queries = manifest.match(/<queries>[\s\S]*?<\/queries>/)?.[0] ?? "";
    expect(queries).toContain('android:name="android.speech.RecognitionService"');
  });
});
