import { describe, expect, it } from "vitest";
import { DEFAULT_APPROVAL_LEVEL, botToolKind, needsPhoneApproval } from "./approval-ladder.js";

const BOT_TOOLS = [
  "read_file",
  "list_files",
  "grep_search",
  "find_symbol",
  "edit_file",
  "write_file",
  "propose_patch",
  "delete_file",
  "propose_command",
  "mcp_list",
  "mcp_call",
  "web_search",
  "web_fetch",
  "save_memory",
  "create_document",
  "ask_bot",
  "list_bots",
  "update_plan",
  "spawn_subagents",
];

describe("bot tool kinds", () => {
  it("maps each bot tool to the kind the ladder reads", () => {
    expect(botToolKind("read_file")).toBe("read");
    expect(botToolKind("list_files")).toBe("search");
    expect(botToolKind("grep_search")).toBe("search");
    expect(botToolKind("find_symbol")).toBe("search");
    expect(botToolKind("edit_file")).toBe("edit");
    expect(botToolKind("write_file")).toBe("edit");
    expect(botToolKind("propose_patch")).toBe("edit");
    expect(botToolKind("delete_file")).toBe("delete");
    expect(botToolKind("propose_command")).toBe("execute");
    expect(botToolKind("mcp_call")).toBe("execute");
    expect(botToolKind("mcp_list")).toBe("read");
    expect(botToolKind("web_search")).toBe("fetch");
    expect(botToolKind("web_fetch")).toBe("fetch");
    expect(botToolKind("save_memory")).toBe("think");
    expect(botToolKind("create_document")).toBe("edit");
    expect(botToolKind("ask_bot")).toBe("other");
    expect(botToolKind("list_bots")).toBe("read");
    expect(botToolKind("update_plan")).toBe("think");
    expect(botToolKind("spawn_subagents")).toBe("other");
  });

  it("treats a tool name it does not know as other", () => {
    expect(botToolKind("some_new_tool")).toBe("other");
  });
});

describe("bot approval levels", () => {
  it("new bots start at Ask", () => {
    expect(DEFAULT_APPROVAL_LEVEL).toBe("ask");
  });

  it("Ask holds edits, commands, network, MCP calls, documents and peers, and lets reads and notes run", () => {
    const ask = (name: string) => needsPhoneApproval("ask", botToolKind(name));
    expect(ask("edit_file")).toBe(true);
    expect(ask("write_file")).toBe(true);
    expect(ask("delete_file")).toBe(true);
    expect(ask("propose_command")).toBe(true);
    expect(ask("mcp_call")).toBe(true);
    expect(ask("web_fetch")).toBe(true);
    expect(ask("web_search")).toBe(true);
    expect(ask("create_document")).toBe(true);
    expect(ask("ask_bot")).toBe(true);
    expect(ask("read_file")).toBe(false);
    expect(ask("grep_search")).toBe(false);
    expect(ask("mcp_list")).toBe(false);
    expect(ask("save_memory")).toBe(false);
    expect(ask("update_plan")).toBe(false);
  });

  it("Auto runs reads and edits, and still asks before commands, network and peers", () => {
    const auto = (name: string) => needsPhoneApproval("auto", botToolKind(name));
    expect(auto("edit_file")).toBe(false);
    expect(auto("create_document")).toBe(false);
    expect(auto("propose_command")).toBe(true);
    expect(auto("mcp_call")).toBe(true);
    expect(auto("web_fetch")).toBe(true);
    expect(auto("ask_bot")).toBe(true);
  });

  it("Turbo asks for no bot tool", () => {
    for (const name of BOT_TOOLS) {
      expect(needsPhoneApproval("turbo", botToolKind(name)), name).toBe(false);
    }
  });

  it("Ultra safe asks before every bot tool, reads included", () => {
    for (const name of BOT_TOOLS) {
      expect(needsPhoneApproval("ultra", botToolKind(name)), name).toBe(true);
    }
  });
});
