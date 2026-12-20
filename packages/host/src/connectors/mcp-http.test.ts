import { describe, expect, it } from "vitest";
import {
  buildPkceAuthUrl,
  callMcpStreamableHttp,
  createPkcePair,
  discoverOAuthMetadata,
  exchangeCodeForToken,
  registerDynamicClient,
} from "./mcp-http.js";

describe("mcp-http connector", () => {
  it("discovers OAuth metadata, registers dynamic client, and exchanges PKCE code", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const u = String(input);
      if (u.endsWith("/.well-known/oauth-protected-resource")) {
        return new Response(
          JSON.stringify({ authorization_servers: ["https://auth.example.com"] }),
          { status: 200 },
        );
      }
      if (u === "https://auth.example.com/.well-known/oauth-authorization-server") {
        return new Response(
          JSON.stringify({
            authorization_endpoint: "https://auth.example.com/authorize",
            token_endpoint: "https://auth.example.com/token",
            registration_endpoint: "https://auth.example.com/register",
          }),
          { status: 200 },
        );
      }
      if (u === "https://auth.example.com/register") {
        return new Response(JSON.stringify({ client_id: "dyn-client-1" }), { status: 200 });
      }
      if (u === "https://auth.example.com/token") {
        return new Response(JSON.stringify({ access_token: "mcp-tok-1", expires_in: 3600 }), {
          status: 200,
        });
      }
      return new Response("not found", { status: 404 });
    };

    const meta = await discoverOAuthMetadata("https://mcp.example.com/mcp", fakeFetch);
    expect(meta.registrationEndpoint).toBe("https://auth.example.com/register");
    const reg = await registerDynamicClient(
      meta.registrationEndpoint!,
      "http://127.0.0.1:7842/cb",
      "Iris",
      fakeFetch,
    );
    expect(reg.clientId).toBe("dyn-client-1");
    const pkce = createPkcePair();
    const authUrl = buildPkceAuthUrl({
      authorizationEndpoint: meta.authorizationEndpoint,
      clientId: reg.clientId,
      redirectUri: "http://127.0.0.1:7842/cb",
      challenge: pkce.challenge,
      state: "st-1",
    });
    expect(authUrl).toContain("code_challenge_method=S256");
    const tok = await exchangeCodeForToken({
      tokenEndpoint: meta.tokenEndpoint,
      clientId: reg.clientId,
      redirectUri: "http://127.0.0.1:7842/cb",
      code: "code-1",
      verifier: pkce.verifier,
      fetch: fakeFetch,
    });
    expect(tok.accessToken).toBe("mcp-tok-1");
  });

  it("calls Streamable HTTP MCP endpoint over JSON and SSE", async () => {
    const sseFetch: typeof fetch = async () =>
      new Response(
        'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"tools":[{"name":"search"}]}}\n\n',
        {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        },
      );
    const out = await callMcpStreamableHttp<{ tools: Array<{ name: string }> }>({
      url: "https://mcp.example.com/mcp",
      method: "tools/list",
      token: "tok",
      fetch: sseFetch,
    });
    expect(out.tools).toEqual([{ name: "search" }]);
  });
});
