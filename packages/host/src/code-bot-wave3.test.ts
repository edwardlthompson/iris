import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { buildBugbotPrompt, formatBugbotFindings, parseBugbotFindings } from "./bugbot-review.js";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import { inspectGraphqlSchema, inspectOpenApiSpec } from "./openapi-inspect.js";
import { POOL_TOOLS, selectScopedTools } from "./pool-tools.js";
import { compactPoolSession } from "./pool-runtime.js";

const tempDirs: string[] = [];
const origHome = process.env.IRIS_HOME;

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  if (origHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = origHome;
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe("Code Bot Wave 3 modules", () => {
  it("parses and formats Bugbot-style findings from fenced JSON (A-028)", () => {
    const prompt = buildBugbotPrompt("+ const x = null.foo;", "Avoid null derefs");
    expect(prompt).toContain("Avoid null derefs");
    const findings = parseBugbotFindings(
      '```json\n{"findings":[{"file":"src/a.ts","line":12,"severity":"critical","category":"bug","summary":"Null deref","suggestedFix":"Use ?."}]}\n```',
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe("critical");
    expect(formatBugbotFindings(findings)).toContain("src/a.ts:12");
  });

  it("inspects OpenAPI JSON and GraphQL SDL schemas (A-066)", () => {
    const oa = inspectOpenApiSpec(
      JSON.stringify({
        info: { title: "Demo", version: "1.0" },
        servers: [{ url: "https://api.example.com" }],
        paths: { "/users": { get: { summary: "List users", operationId: "listUsers" } } },
        components: { schemas: { User: {} } },
      }),
    );
    expect(oa.ok).toBe(true);
    expect(oa.endpoints?.[0]).toMatchObject({ method: "GET", path: "/users" });
    expect(oa.schemas).toEqual(["User"]);

    const gql = inspectGraphqlSchema(
      "type User { id: ID! }\ntype Query {\n  users: [User!]\n}\ntype Mutation {\n  addUser(name: String!): User\n}",
    );
    expect(gql.types).toContain("User");
    expect(gql.queries).toEqual(["users"]);
    expect(gql.mutations).toEqual(["addUser"]);
  });

  it("scopes sqlite and worktree tools when requested (A-065, A-025)", () => {
    const sqlNames = selectScopedTools(POOL_TOOLS, {
      prompt: "Inspect the sqlite database schema and run a query",
    }).map((t) => t.function.name);
    expect(sqlNames).toContain("sqlite_inspect");
    expect(sqlNames).toContain("sqlite_query");

    const wtNames = selectScopedTools(POOL_TOOLS, {
      prompt: "List and prune stale git worktrees",
    }).map((t) => t.function.name);
    expect(wtNames).toContain("worktree_list");
    expect(wtNames).toContain("worktree_prune");
  });

  it("dispatches Wave 3 WS messages in control-code-extras", async () => {
    const home = makeTempDir("iris-w3-home-");
    const repo = makeTempDir("iris-w3-repo-");
    process.env.IRIS_HOME = home;
    const dbFile = join(repo, "app.db");
    const db = new DatabaseSync(dbFile);
    db.exec("CREATE TABLE t (id INTEGER); INSERT INTO t VALUES (7);");
    db.close();

    const sent: Array<Record<string, unknown>> = [];
    const send = (p: Record<string, unknown>) => sent.push(p);

    await handleCodeExtraMessage({ type: "db_schema", path: dbFile }, send, { root: repo });
    expect(sent.at(-1)).toMatchObject({ type: "db_schema_result", ok: true });
    await handleCodeExtraMessage(
      { type: "db_query", path: dbFile, sql: "SELECT id FROM t" },
      send,
      {
        root: repo,
      },
    );
    expect(sent.at(-1)).toMatchObject({
      type: "db_query_result",
      ok: true,
      rows: [{ id: 7 }],
    });
    await handleCodeExtraMessage(
      { type: "openapi_inspect", raw: '{"info":{"title":"X"},"paths":{}}' },
      send,
      {
        root: repo,
      },
    );
    expect(sent.at(-1)).toMatchObject({ type: "openapi_inspect_result", ok: true, title: "X" });
    await handleCodeExtraMessage(
      { type: "graphql_inspect", sdl: "type Query { ping: String }" },
      send,
      {
        root: repo,
      },
    );
    expect(sent.at(-1)).toMatchObject({ type: "graphql_inspect_result", queries: ["ping"] });
    await handleCodeExtraMessage({ type: "traces_list" }, send, { root: repo });
    expect(sent.at(-1)).toMatchObject({ type: "traces_result" });
    await handleCodeExtraMessage({ type: "traces_export" }, send, { root: repo });
    expect(sent.at(-1)).toMatchObject({ type: "traces_export_result" });
    await handleCodeExtraMessage({ type: "worktrees_list" }, send, { root: process.cwd() });
    expect(sent.at(-1)).toMatchObject({ type: "worktrees_result" });
    expect(compactPoolSession("nonexistent-chat", "auth")).toContain("already short");
    writeFileSync(join(repo, "ok.txt"), "1");
  });
});
