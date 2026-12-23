import { describe, expect, it } from "vitest";
import {
  VENICE_REJECTED_DETAIL,
  VENICE_REJECTED_SETUP,
  keyLegReauthOutcome,
  opencodeLegState,
  veniceLegState,
} from "./leg-auth-state.js";

const NOT_SET_UP = "Set VENICE_API_KEY in Setup";

function live(
  over: { keyRejected?: boolean; usdBalance?: number | null; diemBalance?: number | null } = {},
) {
  return { keyRejected: false, usdBalance: 5, diemBalance: null, ...over };
}

describe("veniceLegState", () => {
  it("is on when the key works, the proxy is up and there is balance", () => {
    expect(
      veniceLegState({ configured: true, live: live(), proxy: "up" }, NOT_SET_UP),
    ).toMatchObject({
      on: true,
      authLost: false,
      reason: null,
    });
  });

  it("reports lost authorization only when Venice refuses the key", () => {
    const state = veniceLegState(
      { configured: true, live: live({ keyRejected: true, usdBalance: null }), proxy: "up" },
      NOT_SET_UP,
    );
    expect(state).toMatchObject({
      on: false,
      authLost: true,
      reason: "auth_lost",
      setup: VENICE_REJECTED_SETUP,
    });
  });

  it("does not call an offline proxy lost authorization", () => {
    const state = veniceLegState({ configured: true, live: live(), proxy: "offline" }, NOT_SET_UP);
    expect(state).toMatchObject({ on: false, authLost: false, reason: "proxy_down" });
  });

  it("does not call an empty balance lost authorization", () => {
    const state = veniceLegState(
      { configured: true, live: live({ usdBalance: 0, diemBalance: 0 }), proxy: "up" },
      NOT_SET_UP,
    );
    expect(state).toMatchObject({ on: false, authLost: false, reason: "no_credits" });
  });

  it("is not configured without a key, and shows the setup text", () => {
    const state = veniceLegState({ configured: false, live: null, proxy: "offline" }, NOT_SET_UP);
    expect(state).toMatchObject({
      on: false,
      authLost: false,
      reason: "not_configured",
      setup: NOT_SET_UP,
    });
  });

  it("stays usable when the balance check could not run, as when offline", () => {
    expect(veniceLegState({ configured: true, live: null, proxy: "up" }, NOT_SET_UP).on).toBe(true);
  });

  it("says the pool is not set up when there is no pool file, and names the file", () => {
    const state = veniceLegState(
      { configured: true, live: live(), proxy: "not_configured" },
      NOT_SET_UP,
    );
    expect(state).toMatchObject({ on: false, authLost: false, reason: "not_configured" });
    expect(state.setup).toMatch(/pool\.json/);
  });

  it("names a refused master key apart from an offline proxy, and does not raise Authorization lost", () => {
    const state = veniceLegState({ configured: true, live: live(), proxy: "rejected" }, NOT_SET_UP);
    expect(state).toMatchObject({ on: false, authLost: false, reason: "proxy_rejected" });
    expect(state.setup).toMatch(/master key/);
  });

  it("names a proxy that answers with a server error, and points at its log", () => {
    const state = veniceLegState({ configured: true, live: live(), proxy: "error" }, NOT_SET_UP);
    expect(state).toMatchObject({ on: false, authLost: false, reason: "proxy_error" });
    expect(state.setup).toMatch(/litellm\.log/);
  });

  it("names a proxy that did not answer in time, without calling it offline", () => {
    const state = veniceLegState({ configured: true, live: live(), proxy: "timeout" }, NOT_SET_UP);
    expect(state).toMatchObject({ on: false, authLost: false, reason: "proxy_timeout" });
    expect(state.setup).toMatch(/did not answer in time/);
  });

  it("names a proxy fault before an empty balance, so the fault is not reported as no credits", () => {
    const state = veniceLegState(
      { configured: true, live: live({ usdBalance: 0, diemBalance: 0 }), proxy: "offline" },
      NOT_SET_UP,
    );
    expect(state).toMatchObject({ on: false, reason: "proxy_down" });
  });
});

describe("opencodeLegState", () => {
  it("installed without a DeepSeek or Venice key is not configured, never lost authorization", () => {
    expect(
      opencodeLegState({ binInstalled: true, hasApi: false }, "Install OpenCode"),
    ).toMatchObject({
      on: false,
      authLost: false,
      reason: "not_configured",
    });
  });

  it("is not installed when the binary is missing, and shows the install text", () => {
    expect(
      opencodeLegState({ binInstalled: false, hasApi: true }, "Install OpenCode"),
    ).toMatchObject({
      on: false,
      authLost: false,
      reason: "not_installed",
      setup: "Install OpenCode",
    });
  });

  it("is on when installed and a key is present", () => {
    expect(
      opencodeLegState({ binInstalled: true, hasApi: true }, "Install OpenCode"),
    ).toMatchObject({
      on: true,
      authLost: false,
    });
  });
});

describe("keyLegReauthOutcome", () => {
  it("opens Setup when Venice rejects the key, even if the proxy is up", () => {
    const outcome = keyLegReauthOutcome({
      legId: "venice",
      keyRejected: true,
      poolConnected: true,
      hasDeepseek: false,
    });
    expect(outcome).toEqual({ ok: false, openSetup: true, detail: VENICE_REJECTED_DETAIL });
  });

  it("reconnects Venice through the proxy when it is up and the key works", () => {
    const outcome = keyLegReauthOutcome({
      legId: "venice",
      keyRejected: false,
      poolConnected: true,
      hasDeepseek: false,
    });
    expect(outcome).toEqual({ ok: true, detail: "Reconnected venice via LiteLLM/Venice." });
  });

  it("reconnects OpenCode through DeepSeek when that key is set", () => {
    const outcome = keyLegReauthOutcome({
      legId: "opencode",
      keyRejected: false,
      poolConnected: false,
      hasDeepseek: true,
    });
    expect(outcome).toEqual({ ok: true, detail: "Reconnected opencode via DeepSeek." });
  });

  it("asks for setup when nothing is connected", () => {
    const outcome = keyLegReauthOutcome({
      legId: "venice",
      keyRejected: false,
      poolConnected: false,
      hasDeepseek: false,
    });
    expect(outcome).toMatchObject({ ok: false, openSetup: true });
  });
});
