import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleRulesMessage, RULES_FILES } from "./control-rules.js";

type Sent = Record<string, unknown>;

let root = "";
let sent: Sent[] = [];
const send = (payload: Record<string, unknown>) => {
  sent.push(payload);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-control-rules-"));
  sent = [];
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function permissionsFile(): string {
  return join(root, ".iris", "permissions.json");
}

async function save(file: "permissions" | "hooks", text: string): Promise<Sent> {
  await handleRulesMessage({ type: "repo_rules_save", file, text }, send, root);
  return sent[sent.length - 1] as Sent;
}

describe("Repo rules messages (A-024, A-027 and A-079 phone control)", () => {
  it("names the two rule files the phone may edit", () => {
    expect(Object.keys(RULES_FILES).sort()).toEqual(["hooks", "permissions"]);
    expect(RULES_FILES.permissions).toBe(".iris/permissions.json");
    expect(RULES_FILES.hooks).toBe(".iris/hooks.json");
  });

  it("get answers with the default text when the file does not exist yet", async () => {
    const handled = await handleRulesMessage(
      { type: "repo_rules_get", file: "permissions" },
      send,
      root,
    );
    expect(handled).toBe(true);
    const reply = sent[0] as Sent;
    expect(reply).toMatchObject({
      type: "repo_rules_result",
      file: "permissions",
      exists: false,
      ok: true,
    });
    expect(JSON.parse(String(reply.text))).toMatchObject({
      allow: [],
      deny: [],
      network: { allow: [] },
    });
  });

  it("save writes valid permissions, and get reads them back", async () => {
    const text = JSON.stringify({
      tools: { deny: ["write_file:secret/"], allow: ["mcp_call:docs."] },
      network: { allow: ["api.github.com", "*.npmjs.org"] },
    });
    const reply = await save("permissions", text);
    expect(reply).toMatchObject({ type: "repo_rules_saved", ok: true, file: "permissions" });
    expect(readFileSync(permissionsFile(), "utf8")).toBe(text);

    await handleRulesMessage({ type: "repo_rules_get", file: "permissions" }, send, root);
    expect(sent[sent.length - 1]).toMatchObject({
      type: "repo_rules_result",
      exists: true,
      ok: true,
      text,
    });
  });

  it("save refuses text that is not JSON, and writes nothing", async () => {
    const reply = await save("permissions", "{ allow: [");
    expect(reply).toMatchObject({ type: "repo_rules_saved", ok: false });
    expect(String(reply.error)).toContain("not valid JSON");
    expect(existsSync(permissionsFile())).toBe(false);
  });

  it("save refuses a tool rule for a tool the rules do not cover", async () => {
    const reply = await save(
      "permissions",
      JSON.stringify({ tools: { deny: ["read_file:src/"] } }),
    );
    expect(reply.ok).toBe(false);
    expect(String(reply.error)).toContain("read_file");
    expect(existsSync(permissionsFile())).toBe(false);
  });

  it("save refuses a network entry that is not a host name", async () => {
    const reply = await save(
      "permissions",
      JSON.stringify({ network: { allow: ["https://x.com/path"] } }),
    );
    expect(reply.ok).toBe(false);
    expect(String(reply.error)).toContain("host name");
  });

  it("save refuses a hook event the runtime does not run, and a command list longer than four", async () => {
    const unknown = await save("hooks", JSON.stringify({ Nonsense: ["echo hi"] }));
    expect(unknown.ok).toBe(false);
    expect(String(unknown.error)).toContain("Nonsense");
    const long = await save("hooks", JSON.stringify({ PreToolUse: ["a", "b", "c", "d", "e"] }));
    expect(long.ok).toBe(false);
    expect(String(long.error)).toContain("four");
  });

  it("save writes valid hooks for PreToolUse, PostToolUse and Stop", async () => {
    const text = JSON.stringify({
      PreToolUse: ["echo before"],
      PostToolUse: [],
      Stop: ["echo done"],
    });
    const reply = await save("hooks", text);
    expect(reply.ok).toBe(true);
    expect(readFileSync(join(root, ".iris", "hooks.json"), "utf8")).toBe(text);
  });

  it("refuses a file that is not one of the two rule files", async () => {
    const reply = await handleRulesMessage(
      { type: "repo_rules_save", file: "../../etc", text: "{}" },
      send,
      root,
    );
    expect(reply).toBe(true);
    expect(sent[sent.length - 1]).toMatchObject({ type: "repo_rules_saved", ok: false });
    expect(existsSync(join(root, ".iris"))).toBe(false);
  });

  it("does not handle a message of another type", async () => {
    expect(await handleRulesMessage({ type: "tool_query", action: "repo_map" }, send, root)).toBe(
      false,
    );
    expect(sent).toHaveLength(0);
    mkdirSync(join(root, ".iris"), { recursive: true });
    writeFileSync(join(root, ".iris", "x"), "");
  });
});
