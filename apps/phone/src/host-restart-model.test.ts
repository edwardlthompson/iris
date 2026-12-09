import { describe, expect, it } from "vitest";
import {
  hostRestartFailureText,
  hostRestartStep,
  RESTART_RECONNECT_TRIES,
  restartBannerText,
  restartReconnectDelay,
} from "../www/host-restart-model.js";

describe("restartBannerText", () => {
  it("names each phase so the person can see the restart moving", () => {
    expect(restartBannerText("asking")).toMatch(/Asking the host/);
    expect(restartBannerText("restarting")).toMatch(/restarting/);
    expect(restartBannerText("done")).toBe("Host restarted. Reconnected.");
    expect(restartBannerText("cancelled")).toBe("Host restart cancelled.");
  });

  it("counts reconnect tries from one, out of the total", () => {
    expect(restartBannerText("reconnecting", 0)).toBe(
      `Waiting for the host to come back (try 1 of ${RESTART_RECONNECT_TRIES})…`,
    );
    expect(restartBannerText("reconnecting", 4)).toContain("try 5 of");
  });
});

describe("hostRestartStep", () => {
  it("reconnects once the host accepts the restart", () => {
    expect(hostRestartStep({ type: "host_restart_result", ok: true })).toBe("restarting");
  });

  it("asks the person when a turn is running", () => {
    expect(
      hostRestartStep({ type: "host_restart_result", ok: false, reason: "turn_running" }),
    ).toBe("confirm");
  });

  it("treats a refusal from an older host as a failure", () => {
    expect(hostRestartStep({ type: "host_restart_result", ok: false, reason: "not_offered" })).toBe(
      "failed",
    );
    expect(hostRestartStep(undefined)).toBe("failed");
  });
});

describe("hostRestartFailureText", () => {
  it("explains an older host that cannot restart itself", () => {
    expect(hostRestartFailureText({ reason: "not_offered" })).toMatch(/cannot restart itself/);
  });

  it("gives a generic failure line otherwise", () => {
    expect(hostRestartFailureText({ ok: false })).toMatch(/restart failed/i);
  });
});

describe("restartReconnectDelay", () => {
  it("starts at one second, grows, and caps at four seconds", () => {
    expect(restartReconnectDelay(0)).toBe(1000);
    expect(restartReconnectDelay(1)).toBe(1500);
    expect(restartReconnectDelay(100)).toBe(4000);
  });

  it("keeps trying for about a minute or more", () => {
    let total = 0;
    for (let i = 0; i < RESTART_RECONNECT_TRIES; i++) total += restartReconnectDelay(i);
    expect(total).toBeGreaterThanOrEqual(60_000);
  });
});
