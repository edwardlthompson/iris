import { realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import type { PermissionRequest } from "@iris/adapter-acp";

const ESCALATED_TITLE = /outside (the )?sandbox|without (the )?sandbox|escalat/i;
const WRITE_KINDS = new Set(["edit", "delete", "move", "write"]);

function realOrNearest(path: string): string {
  let cur = path;
  for (let i = 0; i < 64; i++) {
    try {
      return resolve(realpathSync(cur), relative(cur, path));
    } catch {
      const up = dirname(cur);
      if (up === cur) return path;
      cur = up;
    }
  }
  return path;
}

function inside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** Codex 0.179.0+: a sandboxed command that is retried outside the sandbox. */
export function leavesSandbox(request: PermissionRequest): boolean {
  const raw = (request.toolCall.rawInput ?? {}) as Record<string, unknown>;
  if (raw.sandbox_permissions === "require_escalated" || raw.with_escalated_permissions === true) {
    return true;
  }
  return ESCALATED_TITLE.test(request.toolCall.title ?? "");
}

/** A write whose path resolves (through a symlink) outside the workspace. The real path decides, not the link. */
export function writesThroughSymlinkOut(request: PermissionRequest, cwd: string): boolean {
  if (!WRITE_KINDS.has(request.toolCall.kind ?? "")) return false;
  const raw = (request.toolCall.rawInput ?? {}) as Record<string, unknown>;
  const paths = [raw.path, raw.file_path, raw.filePath, raw.target].filter(
    (p): p is string => typeof p === "string" && p.length > 0,
  );
  const root = realOrNearest(resolve(cwd));
  return paths.some((p) => !inside(root, realOrNearest(resolve(cwd, p))));
}

/** Requests that need a fresh phone approval on every level, Turbo included. */
export function needsFreshApproval(request: PermissionRequest, cwd: string): string | null {
  if (leavesSandbox(request)) return "outside sandbox";
  if (writesThroughSymlinkOut(request, cwd)) return "outside workspace";
  return null;
}
