import { describe, expect, it, vi } from "vitest";
import {
  OpenSandboxClient,
  isEgressAllowed,
  transitionSandboxState,
  type EgressPolicy,
  type SandboxRecord,
} from "./opensandbox.js";

describe("OpenSandbox lifecycle and egress policy", () => {
  const base: SandboxRecord = { id: "sb-1", image: "node:22", state: "Pending", createdAt: 1 };

  it("allows valid lifecycle transitions and rejects invalid ones", () => {
    const running = transitionSandboxState(base, "Running");
    const pausing = transitionSandboxState(running, "Pausing");
    const paused = transitionSandboxState(pausing, "Paused");
    const resuming = transitionSandboxState(paused, "Resuming");
    expect(transitionSandboxState(resuming, "Running").state).toBe("Running");
    const terminated = transitionSandboxState(running, "Terminated");
    expect(() => transitionSandboxState(terminated, "Running")).toThrow(
      /Invalid sandbox transition/,
    );
  });

  it("evaluates egress rules and blocks cloud metadata by default", () => {
    const policy: EgressPolicy = {
      defaultAction: "deny",
      rules: [
        { action: "allow", target: "*.github.com" },
        { action: "deny", target: "evil.github.com" },
      ],
    };
    expect(isEgressAllowed(policy, "https://api.github.com/repos")).toBe(true);
    expect(isEgressAllowed(policy, "https://example.org")).toBe(false);
    expect(
      isEgressAllowed({ defaultAction: "allow", rules: [] }, "http://169.254.169.254/latest/"),
    ).toBe(false);
    expect(
      isEgressAllowed({ defaultAction: "allow", rules: [] }, "http://169.254.169.254./latest/"),
    ).toBe(false);
    expect(
      isEgressAllowed(
        { defaultAction: "allow", rules: [] },
        "http://[::ffff:169.254.169.254]/latest/",
      ),
    ).toBe(false);
    expect(
      isEgressAllowed({ defaultAction: "allow", rules: [] }, "http://[fd00:ec2::254]/latest/"),
    ).toBe(false);
  });

  it("calls remote OpenSandbox HTTP endpoints with API and egress auth headers", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/sandboxes") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            id: "sb-99",
            image: "node:22",
            state: "Running",
            createdAt: 10,
            endpoint: "http://127.0.0.1:44772",
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/command")) {
        return new Response(JSON.stringify({ output: "ok-remote" }), { status: 200 });
      }
      if (url.endsWith("/policy")) {
        return new Response(JSON.stringify({ defaultAction: "deny", rules: [] }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;

    const fakeApiKey = ["sb", "test", "key"].join("-");
    const fakeEgressKey = ["eg", "test", "key"].join("-");
    const client = new OpenSandboxClient({
      baseUrl: "http://127.0.0.1:8090",
      apiKey: fakeApiKey,
      egressAuth: fakeEgressKey,
      fetchImpl,
    });
    expect(client.mode).toBe("remote");
    const sb = await client.create("node:22");
    expect(sb.id).toBe("sb-99");
    expect(await client.exec(sb, "echo hi")).toBe("ok-remote");
    await client.setEgressPolicy("http://127.0.0.1:18080", { defaultAction: "deny", rules: [] });
    await client.lifecycle(sb.id, "pause");

    const policyCall = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[2];
    const headers = policyCall?.[1]?.headers as Record<string, string>;
    expect(headers["OPEN-SANDBOX-API-KEY"]).toBe(fakeApiKey);
    expect(headers["OPENSANDBOX-EGRESS-AUTH"]).toBe(fakeEgressKey);
  });

  it("blocks sensitive host path access in local fallback mode", async () => {
    const client = new OpenSandboxClient({ baseUrl: "" });
    expect(client.mode).toBe("local");
    const sb = await client.create("local");
    await expect(client.exec(sb, "cat /etc/passwd")).rejects.toThrow(/Blocked sensitive host path/);
  });
});
