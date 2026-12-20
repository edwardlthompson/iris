import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluateCommandPolicy, evaluateToolPolicy, networkHostsIn } from "./pool-policy.js";

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-policy-rules-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function writePermissions(body: unknown): void {
  mkdirSync(join(dir, ".iris"), { recursive: true });
  writeFileSync(join(dir, ".iris", "permissions.json"), JSON.stringify(body), "utf8");
}

describe("one rule resolver for tools (A-024)", () => {
  it("a deny rule with a path prefix refuses that tool on that path, and nothing else", () => {
    writePermissions({ tools: { deny: ["write_file:secret/"] } });
    expect(evaluateToolPolicy("write_file", "secret/a.txt", dir).decision).toBe("deny");
    expect(evaluateToolPolicy("write_file", "docs/a.txt", dir).decision).toBe("ask");
    expect(evaluateToolPolicy("edit_file", "secret/a.txt", dir).decision).toBe("ask");
  });

  it("a deny on a tool name with no path refuses that tool everywhere", () => {
    writePermissions({ tools: { deny: ["delete_file"] } });
    expect(evaluateToolPolicy("delete_file", "anything.txt", dir).decision).toBe("deny");
    expect(evaluateToolPolicy("write_file", "anything.txt", dir).decision).toBe("ask");
  });

  it("a deny wins over an allow on the same target", () => {
    writePermissions({
      tools: { allow: ["write_file:secret/"], deny: ["write_file:secret/keys"] },
    });
    expect(evaluateToolPolicy("write_file", "secret/keys/a.txt", dir).decision).toBe("deny");
    expect(evaluateToolPolicy("write_file", "secret/other.txt", dir).decision).toBe("allow");
  });

  it("an allow rule for an MCP server skips the question, and other servers still ask", () => {
    writePermissions({ tools: { allow: ["mcp_call:docs."] } });
    expect(evaluateToolPolicy("mcp_call", "docs.search", dir).decision).toBe("allow");
    expect(evaluateToolPolicy("mcp_call", "mail.send", dir).decision).toBe("ask");
  });

  it("a leading ./ and backslashes do not get around a path rule", () => {
    writePermissions({ tools: { deny: ["edit_file:secret/"] } });
    expect(evaluateToolPolicy("edit_file", "./secret/a.txt", dir).decision).toBe("deny");
    expect(evaluateToolPolicy("edit_file", "secret\\a.txt", dir).decision).toBe("deny");
  });

  it("with no permissions file, every tool asks as before", () => {
    expect(evaluateToolPolicy("write_file", "a.txt", dir).decision).toBe("ask");
  });
});

describe("network allowlist for commands (A-027)", () => {
  it("lists the hosts a command reaches by URL or by git@host", () => {
    expect(networkHostsIn("curl -s https://api.github.com/x?a=1 && wget http://Example.com:8080/y")).toEqual([
      "api.github.com",
      "example.com",
    ]);
    expect(networkHostsIn("git clone git@github.com:owner/repo.git")).toEqual(["github.com"]);
    expect(networkHostsIn("node -e \"console.log(1)\"")).toEqual([]);
  });

  it("with an allowlist, a command to an unlisted host is refused", () => {
    writePermissions({ network: { allow: ["api.github.com"] } });
    const hit = evaluateCommandPolicy("curl https://evil.example/x", dir);
    expect(hit.decision).toBe("deny");
    expect(hit.reason).toContain("evil.example");
  });

  it("a listed host, a wildcard subdomain and loopback still go to the usual question", () => {
    writePermissions({ network: { allow: ["api.github.com", "*.npmjs.org"] } });
    expect(evaluateCommandPolicy("curl https://api.github.com/repos", dir).decision).toBe("ask");
    expect(evaluateCommandPolicy("curl https://registry.npmjs.org/x", dir).decision).toBe("ask");
    expect(evaluateCommandPolicy("curl https://npmjs.org/x", dir).decision).toBe("ask");
    expect(evaluateCommandPolicy("curl http://localhost:3000/", dir).decision).toBe("ask");
    expect(evaluateCommandPolicy("node -e \"console.log(1)\"", dir).decision).toBe("ask");
  });

  it("without a network key, nothing is refused for its host", () => {
    writePermissions({ allow: [], deny: [] });
    expect(evaluateCommandPolicy("curl https://evil.example/x", dir).decision).toBe("ask");
  });

  it("an allowlisted command prefix does not get around the network allowlist", () => {
    writePermissions({ allow: ["curl"], network: { allow: ["api.github.com"] } });
    expect(evaluateCommandPolicy("curl https://evil.example/x", dir).decision).toBe("deny");
  });
});
