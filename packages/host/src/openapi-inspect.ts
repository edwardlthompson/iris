export type OpenApiEndpoint = {
  method: string;
  path: string;
  summary: string;
  operationId?: string;
};

/** Explore an OpenAPI/Swagger JSON spec (summary of servers, paths, methods, schemas) (A-066). */
export function inspectOpenApiSpec(rawJson: string): {
  ok: boolean;
  title?: string;
  version?: string;
  servers?: string[];
  endpoints?: OpenApiEndpoint[];
  schemas?: string[];
  error?: string;
} {
  try {
    const doc = JSON.parse(rawJson) as {
      info?: { title?: string; version?: string };
      servers?: Array<{ url?: string }>;
      paths?: Record<string, Record<string, { summary?: string; operationId?: string }>>;
      components?: { schemas?: Record<string, unknown> };
      definitions?: Record<string, unknown>;
    };
    const endpoints: OpenApiEndpoint[] = [];
    for (const [p, methods] of Object.entries(doc.paths || {})) {
      if (!methods || typeof methods !== "object") continue;
      for (const [m, op] of Object.entries(methods)) {
        if (!/^(get|post|put|patch|delete|head|options)$/i.test(m)) continue;
        endpoints.push({
          method: m.toUpperCase(),
          path: p,
          summary: String(op?.summary || "").slice(0, 120),
          ...(op?.operationId ? { operationId: String(op.operationId) } : {}),
        });
      }
    }
    const schemas = Object.keys(doc.components?.schemas || doc.definitions || {}).sort();
    return {
      ok: true,
      title: String(doc.info?.title || "Untitled API"),
      version: String(doc.info?.version || ""),
      servers: (doc.servers || []).map((s) => String(s.url || "")).filter(Boolean),
      endpoints: endpoints.slice(0, 200),
      schemas: schemas.slice(0, 200),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Extract root operations and named types from GraphQL SDL text (A-066). */
export function inspectGraphqlSchema(sdl: string): {
  types: string[];
  queries: string[];
  mutations: string[];
} {
  const types: string[] = [];
  for (const m of sdl.matchAll(/^(?:type|input|interface|enum|union)\s+([A-Za-z_]\w*)/gm)) {
    if (m[1]) types.push(m[1]);
  }
  const fieldsOf = (rootType: "Query" | "Mutation"): string[] => {
    const body = new RegExp(`type\\s+${rootType}\\s*\\{([\\s\\S]*?)\\}`, "m").exec(sdl)?.[1] ?? "";
    return [...body.matchAll(/^\s*([A-Za-z_]\w*)\s*(?:\(|:)/gm)]
      .map((m) => m[1]!)
      .filter(Boolean)
      .slice(0, 100);
  };
  return {
    types: types.slice(0, 200),
    queries: fieldsOf("Query"),
    mutations: fieldsOf("Mutation"),
  };
}
