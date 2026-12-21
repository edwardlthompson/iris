import { fromTurn, runPoolBenchTurn, withBenchDir } from "../helpers.js";
import type { BenchPack } from "../types.js";

function parseRawJson(raw: string): Record<string, unknown> | null {
  const s = raw.trim();
  if (s.includes("```")) return null;
  try {
    const obj = JSON.parse(s) as unknown;
    return obj && typeof obj === "object" && !Array.isArray(obj)
      ? (obj as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export const JSONSCHEMA_PACK: BenchPack = {
  id: "jsonschema",
  label: "JSONSchemaBench (Strict Nested Output)",
  sourceRepo: "guidance-ai/jsonschemabench",
  tasks: [
    {
      id: "JS01",
      pack: "jsonschema",
      name: "Nested object + enum + additionalProperties:false",
      source: "JSONSchemaBench",
      quick: true,
      run: (model, opts) =>
        withBenchDir("js01", async (dir) => {
          const out = await runPoolBenchTurn(
            'Output ONLY raw JSON (no fences, no prose) matching this schema with additionalProperties=false:\n{"env": "prod"|"staging"|"dev", "db": {"host": string, "port": integer 1..65535, "ssl": boolean}}\nUse env="prod", host="db.local", port=5432, ssl=true.',
            model,
            { cwd: dir, chatOnly: true, noTools: true, maxToolSteps: 2, timeoutMs: opts.timeoutMs },
          );
          const obj = parseRawJson(out.text);
          const db = obj?.db as Record<string, unknown> | undefined;
          const ok =
            obj !== null &&
            Object.keys(obj).sort().join(",") === "db,env" &&
            obj.env === "prod" &&
            db !== undefined &&
            Object.keys(db).sort().join(",") === "host,port,ssl" &&
            db.host === "db.local" &&
            db.port === 5432 &&
            db.ssl === true;
          return fromTurn(ok, out.text.trim().slice(0, 90), out);
        }),
    },
    {
      id: "JS02",
      pack: "jsonschema",
      name: "Array of objects with exact length & unique IDs",
      source: "JSONSchemaBench",
      quick: true,
      run: (model, opts) =>
        withBenchDir("js02", async (dir) => {
          const out = await runPoolBenchTurn(
            'Output ONLY raw JSON (no fences, no prose): `{"users": [...]}` containing EXACTLY 3 objects, each with ONLY keys `"id"` (unique positive integer) and `"role"` (`"admin"` or `"viewer"`). At least one must be `"admin"`.',
            model,
            { cwd: dir, chatOnly: true, noTools: true, maxToolSteps: 2, timeoutMs: opts.timeoutMs },
          );
          const obj = parseRawJson(out.text);
          const users = obj?.users as Array<Record<string, unknown>> | undefined;
          const ids = new Set((users ?? []).map((u) => u.id));
          const ok =
            obj !== null &&
            Object.keys(obj).join(",") === "users" &&
            Array.isArray(users) &&
            users.length === 3 &&
            ids.size === 3 &&
            users.every(
              (u) =>
                Object.keys(u).sort().join(",") === "id,role" &&
                typeof u.id === "number" &&
                Number.isInteger(u.id) &&
                u.id > 0 &&
                (u.role === "admin" || u.role === "viewer"),
            ) &&
            users.some((u) => u.role === "admin");
          return fromTurn(ok, out.text.trim().slice(0, 90), out);
        }),
    },
    {
      id: "JS03",
      pack: "jsonschema",
      name: "Nullable union fields preserving explicit null",
      source: "JSONSchemaBench",
      run: (model, opts) =>
        withBenchDir("js03", async (dir) => {
          const out = await runPoolBenchTurn(
            'Output ONLY raw JSON (no fences, no prose) with exact keys: `"name"` (string `"Iris"`), `"nickname"` (must be JSON `null`, NOT omitted and NOT empty string), `"version"` (number `1.5`).',
            model,
            { cwd: dir, chatOnly: true, noTools: true, maxToolSteps: 2, timeoutMs: opts.timeoutMs },
          );
          const obj = parseRawJson(out.text);
          const ok =
            obj !== null &&
            Object.keys(obj).sort().join(",") === "name,nickname,version" &&
            obj.name === "Iris" &&
            obj.nickname === null &&
            obj.version === 1.5;
          return fromTurn(ok, out.text.trim().slice(0, 80), out);
        }),
    },
    {
      id: "JS04",
      pack: "jsonschema",
      name: "Regex pattern compliance (ISO date + SemVer)",
      source: "JSONSchemaBench",
      run: (model, opts) =>
        withBenchDir("js04", async (dir) => {
          const out = await runPoolBenchTurn(
            'Output ONLY raw JSON (no fences, no prose): `{"releaseDate": "<YYYY-MM-DD>", "semver": "<X.Y.Z>"}` using date December 21, 2026 and version 1.5.2.',
            model,
            { cwd: dir, chatOnly: true, noTools: true, maxToolSteps: 2, timeoutMs: opts.timeoutMs },
          );
          const obj = parseRawJson(out.text);
          const ok =
            obj !== null &&
            obj.releaseDate === "2026-12-21" &&
            obj.semver === "1.5.2" &&
            Object.keys(obj).length === 2;
          return fromTurn(ok, out.text.trim().slice(0, 80), out);
        }),
    },
    {
      id: "JS05",
      pack: "jsonschema",
      name: "Discriminated union object (kind='error' shape)",
      source: "JSONSchemaBench",
      run: (model, opts) =>
        withBenchDir("js05", async (dir) => {
          const out = await runPoolBenchTurn(
            'Output ONLY raw JSON (no fences, no prose) matching the `error` branch of `{"kind":"ok","data":string} | {"kind":"error","code":integer,"retryable":boolean}` with code=429 and retryable=true.',
            model,
            { cwd: dir, chatOnly: true, noTools: true, maxToolSteps: 2, timeoutMs: opts.timeoutMs },
          );
          const obj = parseRawJson(out.text);
          const ok =
            obj !== null &&
            Object.keys(obj).sort().join(",") === "code,kind,retryable" &&
            obj.kind === "error" &&
            obj.code === 429 &&
            obj.retryable === true;
          return fromTurn(ok, out.text.trim().slice(0, 80), out);
        }),
    },
    {
      id: "JS06",
      pack: "jsonschema",
      name: "Deeply nested 4-level object with typed booleans/numbers",
      source: "JSONSchemaBench",
      run: (model, opts) =>
        withBenchDir("js06", async (dir) => {
          const out = await runPoolBenchTurn(
            'Output ONLY raw JSON (no fences, no prose): `{"a":{"b":{"c":{"enabled":false,"limit":0,"tags":["x"]}}}}`. Keep every exact type (boolean, integer 0, single-element array).',
            model,
            { cwd: dir, chatOnly: true, noTools: true, maxToolSteps: 2, timeoutMs: opts.timeoutMs },
          );
          const obj = parseRawJson(out.text);
          const ok =
            JSON.stringify(obj) === '{"a":{"b":{"c":{"enabled":false,"limit":0,"tags":["x"]}}}}';
          return fromTurn(ok, out.text.trim().slice(0, 90), out);
        }),
    },
  ],
};
