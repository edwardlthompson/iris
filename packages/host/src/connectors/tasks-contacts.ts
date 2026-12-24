import { mkdirSync, writeFileSync } from "node:fs";
import { jsonArray, readStateFile } from "../state-file.js";
import { homedir } from "node:os";
import { join } from "node:path";

export interface LocalContact {
  name: string;
  emails: string[];
  phones: string[];
  org?: string;
}

export interface LocalTask {
  id: string;
  title: string;
  done: boolean;
  due?: string;
  tags?: string[];
  createdAt: number;
}

/** Parse vCard (.vcf) text into structured contacts (B-012). */
export function parseVCardContacts(vcf: string, query = ""): LocalContact[] {
  const blocks = String(vcf || "")
    .split(/BEGIN:VCARD/i)
    .slice(1);
  const out: LocalContact[] = [];
  const q = query.trim().toLowerCase();
  for (const raw of blocks) {
    const body = raw.split(/END:VCARD/i)[0] || "";
    const lines = body.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
    let name = "";
    let org = "";
    const emails: string[] = [];
    const phones: string[] = [];
    for (const ln of lines) {
      const idx = ln.indexOf(":");
      if (idx < 0) continue;
      const key = ln.slice(0, idx).toUpperCase().split(";")[0] || "";
      const val = ln.slice(idx + 1).trim();
      if (!val) continue;
      if (key === "FN") name = val;
      else if (key === "ORG") org = val.replace(/;/g, " ").trim();
      else if (key === "EMAIL") emails.push(val);
      else if (key === "TEL") phones.push(val);
    }
    if (!name && !emails.length && !phones.length) continue;
    const item: LocalContact = {
      name: name || emails[0] || phones[0] || "Contact",
      emails,
      phones,
      ...(org ? { org } : {}),
    };
    if (
      !q ||
      `${item.name} ${item.org || ""} ${emails.join(" ")} ${phones.join(" ")}`
        .toLowerCase()
        .includes(q)
    ) {
      out.push(item);
    }
  }
  return out;
}

function tasksPath(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "tasks.json");
}

export function listLocalTasks(): LocalTask[] {
  // Rule R-02: saveLocalTask and deleteLocalTask write this list back, so an unreadable list is kept aside.
  return readStateFile(tasksPath(), [] as LocalTask[], (text) => jsonArray<LocalTask>(text));
}

export function saveLocalTask(input: {
  id?: string;
  title: string;
  due?: string;
  tags?: string[];
  done?: boolean;
}): LocalTask[] {
  const list = listLocalTasks();
  const id =
    input.id || `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const idx = list.findIndex((t) => t.id === id);
  const prev = idx >= 0 ? list[idx] : undefined;
  const due = input.due ?? prev?.due;
  const tags = input.tags ?? prev?.tags;
  const rec: LocalTask = {
    id,
    title: String(input.title || prev?.title || "Task")
      .trim()
      .slice(0, 200),
    done: input.done ?? prev?.done ?? false,
    ...(due ? { due: String(due) } : {}),
    ...(tags ? { tags } : {}),
    createdAt: prev?.createdAt ?? Date.now(),
  };
  if (idx >= 0) list[idx] = rec;
  else list.push(rec);
  writeFileSync(tasksPath(), JSON.stringify(list, null, 2), "utf8");
  return list;
}

export function deleteLocalTask(id: string): LocalTask[] {
  const next = listLocalTasks().filter((t) => t.id !== id);
  writeFileSync(tasksPath(), JSON.stringify(next, null, 2), "utf8");
  return next;
}

/** List issues from a GitLab project via REST API (`GITLAB_TOKEN`) (B-012). */
export async function listGitLabIssues(
  projectPath: string,
  opts?: { baseUrl?: string; token?: string; fetchFn?: typeof fetch },
): Promise<{
  ok: boolean;
  issues?: Array<{ iid: number; title: string; state: string; web_url: string }>;
  error?: string;
}> {
  const token = (opts?.token ?? process.env.GITLAB_TOKEN ?? "").trim();
  if (!token) return { ok: false, error: "GITLAB_TOKEN is not configured." };
  const base = (opts?.baseUrl ?? process.env.GITLAB_URL ?? "https://gitlab.com").replace(
    /\/+$/,
    "",
  );
  const fn = opts?.fetchFn ?? fetch;
  try {
    const res = await fn(
      `${base}/api/v4/projects/${encodeURIComponent(projectPath)}/issues?state=opened&per_page=20`,
      {
        headers: { "PRIVATE-TOKEN": token },
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) return { ok: false, error: `GitLab HTTP ${res.status}` };
    const rows = (await res.json()) as Array<{
      iid: number;
      title: string;
      state: string;
      web_url: string;
    }>;
    return { ok: true, issues: rows };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
