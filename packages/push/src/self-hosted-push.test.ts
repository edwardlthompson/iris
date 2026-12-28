import { describe, expect, it, vi } from "vitest";
import { createGotifyTransporter, createNtfyTransporter } from "./self-hosted-push.js";

const device = { provider: "ntfy" as const, token: "https://ntfy.example/iris" };
const payload = {
  threadId: "t1",
  approvalId: "r1",
  title: "Approval needed",
};

describe("self-hosted FOSS push adapters (INSP-07)", () => {
  it("posts approval pushes to ntfy and gotify without proprietary FCM", async () => {
    const fn = vi.fn<typeof fetch>().mockResolvedValue(new Response("ok", { status: 200 }));
    const ntfy = createNtfyTransporter({
      serverUrl: "https://ntfy.example",
      topic: "iris",
      fetchFn: fn,
    });
    await ntfy.register(device);
    expect(await ntfy.sendApproval(device, payload)).toEqual({ ok: true });
    expect(fn.mock.calls[0]?.[0]).toBe("https://ntfy.example/iris");
    const gotify = createGotifyTransporter({
      serverUrl: "https://gotify.example",
      appToken: "app-tok",
      fetchFn: fn,
    });
    await gotify.register(device);
    expect(await gotify.sendApproval(device, payload)).toEqual({ ok: true });
    expect(fn.mock.calls[1]?.[0]).toBe("https://gotify.example/message");
  });
});
