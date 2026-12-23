import { describe, expect, it } from "vitest";
import { extractOtpCodeFromEmail } from "./browser/otp-extract.js";
import { probeLocalBotTools } from "./local-tools-doctor.js";
import { buildDesktopCaptureCommand, buildTileWindowsCommand } from "./pc-control.js";

describe("Wave 5 heavy local bot tools (#128–#133)", () => {
  it("B-018 (#129): builds approval-gated window tiling & screenshot commands for Windows and Linux", () => {
    expect(buildTileWindowsCommand("left-right", "win32")?.args.join(" ")).toContain(
      "TileHorizontally",
    );
    expect(buildTileWindowsCommand("maximize", "linux")?.command).toBe("wmctrl");
    expect(buildDesktopCaptureCommand("C:\\tmp\\shot.png", "win32")?.args.join(" ")).toContain(
      "CopyFromScreen",
    );
    expect(buildDesktopCaptureCommand("/tmp/shot.png", "linux")?.command).toBe("scrot");
  });

  it("B-019 (#130): extracts 2FA/OTP codes while ignoring years and prices", () => {
    const hit = extractOtpCodeFromEmail(
      {
        subject: "Your verification code is 482910",
        body: "Valid until 2026. Total $1299.",
        from: "noreply@github.com",
      },
      { domainHint: "github.com" },
    );
    expect(hit).toEqual({ code: "482910", confidence: "high", source: "subject" });

    const miss = extractOtpCodeFromEmail({
      subject: "Receipt for 2026",
      body: "You paid $1200 today.",
      from: "billing@example.com",
    });
    expect(miss).toBeNull();
  });

  it("B-017/B-026/B-027/B-028 (#128,#131–#133): probes all 6 local bot tools with platform install hints", () => {
    const fakeExec = (bin: string) =>
      bin === "ffmpeg"
        ? "ffmpeg version 7.1"
        : (() => {
            throw new Error("ENOENT");
          })();
    const res = probeLocalBotTools("win32", fakeExec as never);
    expect(res).toHaveLength(6);
    expect(res.find((t) => t.id === "ffmpeg")?.installed).toBe(true);
    expect(res.find((t) => t.id === "docker")?.installHint).toContain("winget");
    expect(res.find((t) => t.id === "whisper")?.installed).toBe(false);
    expect(res.find((t) => t.id === "piper")?.installHint).toContain("piper-tts");
  });
});
