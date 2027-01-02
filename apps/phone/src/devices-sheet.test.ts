// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { devicesShellHtml, renderDevices } from "../www/devices-sheet.js";

const NOW = Date.parse("2026-12-30T12:00:00Z");

function sheet(): HTMLElement {
  const body = document.createElement("div");
  body.innerHTML = devicesShellHtml();
  return body;
}

describe("the PC's Devices sheet", () => {
  it("shows the code in two halves, with its countdown", () => {
    const body = sheet();
    renderDevices(
      body,
      {
        type: "devices",
        code: { value: "482913", expiresAt: NOW + 590_000 },
        pending: [],
        devices: [],
      },
      vi.fn(),
      NOW,
    );
    const code = body.querySelector("[data-dev-code]")?.textContent ?? "";
    expect(code).toContain("482 913");
    expect(code).toContain("9:50");
  });

  it("shows a phone's name as text, never as markup", () => {
    const body = sheet();
    const hostile = '<img src="x" onerror="window.__hit=1">';
    renderDevices(
      body,
      {
        type: "devices",
        code: null,
        pending: [{ id: "p1", label: hostile, requestedAt: NOW - 5_000, expiresAt: NOW + 100_000 }],
        devices: [],
      },
      vi.fn(),
      NOW,
    );
    expect(body.querySelector("[data-dev-pending] img")).toBeNull();
    expect(body.querySelector("[data-dev-pending]")?.textContent).toContain(hostile);
  });

  it("sends the PC's answer for a waiting phone", () => {
    const body = sheet();
    const send = vi.fn();
    renderDevices(
      body,
      {
        type: "devices",
        code: null,
        pending: [
          { id: "p1", label: "Android 17 · CPH2655", requestedAt: NOW, expiresAt: NOW + 120_000 },
        ],
        devices: [],
      },
      send,
      NOW,
    );
    const buttons = [...body.querySelectorAll<HTMLButtonElement>("[data-dev-pending] button")];
    buttons.find((b) => b.textContent === "Allow")?.click();
    buttons.find((b) => b.textContent === "Deny")?.click();
    expect(send.mock.calls).toEqual([
      [{ type: "pair_decide", id: "p1", allow: true }],
      [{ type: "pair_decide", id: "p1", allow: false }],
    ]);
  });

  it("removes a paired device only on the second tap", () => {
    const body = sheet();
    const send = vi.fn();
    const device = {
      id: "d1",
      label: "Android 16 · SM-T875",
      pairedAt: NOW - 86_400_000,
      lastSeenAt: NOW - 60_000,
      live: true,
      mediaKey: true,
    };
    renderDevices(body, { type: "devices", code: null, pending: [], devices: [device] }, send, NOW);
    const remove = () => body.querySelector<HTMLButtonElement>("[data-dev-list] button");
    remove()?.click();
    expect(send).not.toHaveBeenCalled();
    expect(remove()?.textContent).toBe("Tap again to remove");
    remove()?.click();
    expect(send).toHaveBeenCalledWith({ type: "device_remove", id: "d1" });
  });

  it("shows when a device was paired and last seen, from the host's ISO times", () => {
    const body = sheet();
    renderDevices(
      body,
      {
        type: "devices",
        code: null,
        pending: [],
        devices: [
          {
            id: "d2",
            label: "Android 17 · CPH2655",
            pairedAt: "2026-12-30T11:00:00.000Z",
            lastSeenAt: "2026-12-30T11:55:00.000Z",
            live: false,
            mediaKey: false,
          },
        ],
      },
      vi.fn(),
      NOW,
    );
    expect(body.querySelector("[data-dev-list]")?.textContent).toContain(
      "Paired 1 h ago · last seen 5 min ago",
    );
    expect(body.querySelector("[data-dev-list]")?.textContent).toContain("ID: d2");
    expect(body.querySelector("[data-dev-list]")?.textContent).toContain("Copy ID");
  });

  it("shows live Disconnect, This device marker, and QR invite generator", () => {
    const body = sheet();
    const send = vi.fn();
    renderDevices(
      body,
      {
        type: "devices",
        code: null,
        pending: [],
        devices: [
          {
            id: "d3",
            label: "My PC",
            pairedAt: NOW - 60_000,
            lastSeenAt: NOW,
            live: true,
            isCurrent: true,
            role: "admin",
          },
        ],
      },
      send,
      NOW,
      { bots: [{ id: "chefbot1", name: "Chef Bot" }], hostWs: "wss://demo.trycloudflare.com" },
    );
    const listText = body.querySelector("[data-dev-list]")?.textContent ?? "";
    expect(listText).toContain("This device");
    expect(listText).toContain("Disconnect");
    const disc = [...body.querySelectorAll<HTMLButtonElement>("[data-dev-list] button")].find(
      (b) => b.textContent === "Disconnect",
    );
    disc?.click();
    expect(send).toHaveBeenCalledWith({ type: "device_disconnect", id: "d3" });
    const gen = [...body.querySelectorAll<HTMLButtonElement>("[data-dev-invite] button")].find(
      (b) => b.textContent === "Generate QR Invite",
    );
    gen?.click();
    expect(send).toHaveBeenCalledWith({
      type: "pair_invite_create",
      role: "bot_guest",
      label: "Guest Phone",
      allowedBotIds: ["chefbot1"],
    });
  });
});
