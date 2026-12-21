import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type NotebookAction = "read" | "edit_cell" | "add_cell" | "delete_cell" | "execute";

export interface NotebookInput {
  action: NotebookAction;
  path: string;
  cellIndex?: number;
  cellType?: "code" | "markdown";
  source?: string;
}

interface NbCell {
  cell_type: "code" | "markdown" | string;
  source: string[] | string;
  metadata?: Record<string, unknown>;
  outputs?: unknown[];
  execution_count?: number | null;
}

interface NbJson {
  cells: NbCell[];
  metadata?: Record<string, unknown>;
  nbformat?: number;
  nbformat_minor?: number;
}

function toLines(src: string): string[] {
  const parts = src.replace(/\r\n/g, "\n").split("\n");
  return parts.map((line, i) => (i < parts.length - 1 ? `${line}\n` : line));
}

function cellText(cell: NbCell): string {
  return Array.isArray(cell.source) ? cell.source.join("") : String(cell.source || "");
}

/** Read or edit cells inside a `.ipynb` Jupyter Notebook in the locked repo. */
export function runNotebookTool(input: NotebookInput, root = lockedRepo().path): string {
  const loc = resolveLockedPath(input.path, root);
  if (!loc) return "Rejected: path must stay inside the locked repo.";
  if (!loc.clean.endsWith(".ipynb")) return "Rejected: target file must end with .ipynb.";
  if (!existsSync(loc.abs)) return `Notebook not found: ${loc.clean}`;
  let nb: NbJson;
  try {
    nb = JSON.parse(readFileSync(loc.abs, "utf8")) as NbJson;
    if (!Array.isArray(nb.cells)) return "Invalid notebook: missing cells array.";
  } catch (err) {
    return `Failed to parse notebook: ${err instanceof Error ? err.message : String(err)}`;
  }
  if (input.action === "read") {
    return (
      nb.cells
        .map((c, idx) => `[Cell ${idx} · ${c.cell_type}]\n${cellText(c)}`)
        .join("\n---\n")
        .slice(0, 12_000) || "(empty notebook)"
    );
  }
  const idx = Number(input.cellIndex ?? -1);
  if (input.action === "edit_cell") {
    if (idx < 0 || idx >= nb.cells.length)
      return `Cell index ${idx} out of range (0..${nb.cells.length - 1}).`;
    const cell = nb.cells[idx]!;
    cell.source = toLines(String(input.source ?? ""));
    if (input.cellType) cell.cell_type = input.cellType;
    writeFileSync(loc.abs, JSON.stringify(nb, null, 2) + "\n", "utf8");
    return `Updated cell ${idx} in ${loc.clean}.`;
  }
  if (input.action === "add_cell") {
    const newCell: NbCell = {
      cell_type: input.cellType === "markdown" ? "markdown" : "code",
      metadata: {},
      source: toLines(String(input.source ?? "")),
      ...(input.cellType === "markdown" ? {} : { execution_count: null, outputs: [] }),
    };
    const at = idx >= 0 && idx <= nb.cells.length ? idx : nb.cells.length;
    nb.cells.splice(at, 0, newCell);
    writeFileSync(loc.abs, JSON.stringify(nb, null, 2) + "\n", "utf8");
    return `Inserted ${newCell.cell_type} cell at index ${at} in ${loc.clean}.`;
  }
  if (input.action === "delete_cell") {
    if (idx < 0 || idx >= nb.cells.length) return `Cell index ${idx} out of range.`;
    nb.cells.splice(idx, 1);
    writeFileSync(loc.abs, JSON.stringify(nb, null, 2) + "\n", "utf8");
    return `Deleted cell ${idx} from ${loc.clean}.`;
  }
  if (input.action === "execute") {
    return "Use runNotebookToolAsync for notebook execution.";
  }
  return `Unknown notebook action: ${String(input.action)}`;
}

const JUPYTER_EXEC_PY = `
import json, sys, queue
from jupyter_client import KernelManager

nb_path = sys.argv[1]
target_idx = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2] != "-1" else -1
with open(nb_path, "r", encoding="utf-8") as f:
    nb = json.load(f)

km = KernelManager(kernel_name="python3")
km.start_kernel()
kc = km.client()
kc.start_channels()
kc.wait_for_ready(timeout=20)

summaries = []
try:
    for idx, cell in enumerate(nb.get("cells", [])):
        if cell.get("cell_type") != "code":
            continue
        if target_idx >= 0 and idx != target_idx:
            continue
        src = "".join(cell.get("source", [])) if isinstance(cell.get("source"), list) else str(cell.get("source", ""))
        msg_id = kc.execute(src)
        outputs = []
        exec_count = None
        while True:
            msg = kc.get_iopub_msg(timeout=30)
            if msg.get("parent_header", {}).get("msg_id") != msg_id:
                continue
            mtype = msg.get("msg_type")
            content = msg.get("content", {})
            if mtype == "execute_input":
                exec_count = content.get("execution_count")
            elif mtype == "stream":
                outputs.append({"output_type": "stream", "name": content.get("name", "stdout"), "text": content.get("text", "")})
            elif mtype in ("execute_result", "display_data"):
                outputs.append({"output_type": mtype, "data": content.get("data", {}), "metadata": content.get("metadata", {})})
            elif mtype == "error":
                outputs.append({"output_type": "error", "ename": content.get("ename", "Error"), "evalue": content.get("evalue", ""), "traceback": content.get("traceback", [])})
            elif mtype == "status" and content.get("execution_state") == "idle":
                break
        cell["outputs"] = outputs
        if exec_count is not None:
            cell["execution_count"] = exec_count
        rendered = []
        for o in outputs:
            if o["output_type"] == "stream":
                rendered.append(o["text"].rstrip())
            elif o["output_type"] in ("execute_result", "display_data"):
                rendered.append(str(o.get("data", {}).get("text/plain", "[rich output]")))
            elif o["output_type"] == "error":
                rendered.append(f"{o['ename']}: {o['evalue']}")
        summaries.append(f"[Cell {idx}]\\n" + ("\\n".join(rendered) if rendered else "(no output)"))
finally:
    kc.stop_channels()
    km.shutdown_kernel(now=True)

with open(nb_path, "w", encoding="utf-8") as f:
    json.dump(nb, f, indent=2)
    f.write("\\n")

print("\\n---\\n".join(summaries) if summaries else "No code cells executed.")
`;

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

const KERNEL_DAEMON_PY = `
import json, sys, queue
from jupyter_client import KernelManager

km = KernelManager(kernel_name="python3")
km.start_kernel()
kc = km.client()
kc.start_channels()
kc.wait_for_ready(timeout=20)
print(json.dumps({"ready": True}), flush=True)

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req = json.loads(line)
    if req.get("cmd") == "shutdown":
        break
    nb_path = req["nb_path"]
    target_idx = int(req.get("target_idx", -1))
    with open(nb_path, "r", encoding="utf-8") as f:
        nb = json.load(f)
    summaries = []
    for idx, cell in enumerate(nb.get("cells", [])):
        if cell.get("cell_type") != "code":
            continue
        if target_idx >= 0 and idx != target_idx:
            continue
        src = "".join(cell.get("source", [])) if isinstance(cell.get("source"), list) else str(cell.get("source", ""))
        msg_id = kc.execute(src)
        outputs = []
        exec_count = None
        while True:
            msg = kc.get_iopub_msg(timeout=30)
            if msg.get("parent_header", {}).get("msg_id") != msg_id:
                continue
            mtype = msg.get("msg_type")
            content = msg.get("content", {})
            if mtype == "execute_input":
                exec_count = content.get("execution_count")
            elif mtype == "stream":
                outputs.append({"output_type": "stream", "name": content.get("name", "stdout"), "text": content.get("text", "")})
            elif mtype in ("execute_result", "display_data"):
                outputs.append({"output_type": mtype, "data": content.get("data", {}), "metadata": content.get("metadata", {})})
            elif mtype == "error":
                outputs.append({"output_type": "error", "ename": content.get("ename", "Error"), "evalue": content.get("evalue", ""), "traceback": content.get("traceback", [])})
            elif mtype == "status" and content.get("execution_state") == "idle":
                break
        cell["outputs"] = outputs
        if exec_count is not None:
            cell["execution_count"] = exec_count
        rendered = []
        for o in outputs:
            if o["output_type"] == "stream":
                rendered.append(o["text"].rstrip())
            elif o["output_type"] in ("execute_result", "display_data"):
                data = o.get("data", {})
                if "image/png" in data:
                    rendered.append(f"[image/png base64 {len(str(data['image/png']))} chars]")
                elif "text/html" in data:
                    rendered.append(str(data["text/html"])[:400])
                else:
                    rendered.append(str(data.get("text/plain", "[rich output]")))
            elif o["output_type"] == "error":
                rendered.append(f"{o['ename']}: {o['evalue']}")
        summaries.append(f"[Cell {idx}]\\n" + ("\\n".join(rendered) if rendered else "(no output)"))
    with open(nb_path, "w", encoding="utf-8") as f:
        json.dump(nb, f, indent=2)
        f.write("\\n")
    print(json.dumps({"ok": True, "summary": "\\n---\\n".join(summaries) if summaries else "No code cells executed."}), flush=True)

kc.stop_channels()
km.shutdown_kernel(now=True)
`;

interface PersistentKernelEntry {
  proc: ChildProcessWithoutNullStreams;
  buf: string;
  idleTimer: ReturnType<typeof setTimeout>;
  waiter: ((line: string) => void) | null;
}
const persistentKernels = new Map<string, PersistentKernelEntry>();
const KERNEL_IDLE_MS = 5 * 60_000;

/** Close and reset persistent Jupyter kernel session(s) (A-064). */
export function resetNotebookKernel(cwd?: string): void {
  const keys = cwd ? [cwd] : [...persistentKernels.keys()];
  for (const k of keys) {
    const e = persistentKernels.get(k);
    if (!e) continue;
    clearTimeout(e.idleTimer);
    persistentKernels.delete(k);
    try {
      e.proc.stdin.write(JSON.stringify({ cmd: "shutdown" }) + "\n");
    } catch {
      /* ignore */
    }
    e.proc.kill();
  }
}

async function execInPersistentKernel(
  cwd: string,
  nbAbs: string,
  targetIdx: number,
  pythonBin: string,
): Promise<string> {
  let entry = persistentKernels.get(cwd);
  if (!entry || entry.proc.exitCode !== null) {
    const proc = spawn(pythonBin, ["-u", "-c", KERNEL_DAEMON_PY], {
      cwd,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const created: PersistentKernelEntry = {
      proc,
      buf: "",
      waiter: null,
      idleTimer: setTimeout(() => resetNotebookKernel(cwd), KERNEL_IDLE_MS),
    };
    created.idleTimer.unref?.();
    proc.stdout.on("data", (chunk: Buffer) => {
      created.buf += chunk.toString("utf8");
      const nl = created.buf.indexOf("\n");
      if (nl >= 0) {
        const line = created.buf.slice(0, nl).trim();
        created.buf = created.buf.slice(nl + 1);
        const w = created.waiter;
        created.waiter = null;
        w?.(line);
      }
    });
    proc.on("exit", () => {
      if (persistentKernels.get(cwd) === created) persistentKernels.delete(cwd);
    });
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error("Jupyter kernel start timeout")), 25_000);
      created.waiter = () => {
        clearTimeout(t);
        res();
      };
      proc.once("error", (err) => {
        clearTimeout(t);
        rej(err);
      });
    });
    persistentKernels.set(cwd, created);
    entry = created;
  } else {
    clearTimeout(entry.idleTimer);
    entry.idleTimer = setTimeout(() => resetNotebookKernel(cwd), KERNEL_IDLE_MS);
    entry.idleTimer.unref?.();
  }
  return new Promise<string>((res, rej) => {
    const t = setTimeout(() => rej(new Error("Notebook execution timed out")), 45_000);
    entry!.waiter = (line) => {
      clearTimeout(t);
      try {
        const parsed = JSON.parse(line) as { summary?: string };
        res(String(parsed.summary || "Executed.").slice(0, 12_000));
      } catch {
        res(line.slice(0, 12_000));
      }
    };
    entry!.proc.stdin.write(JSON.stringify({ nb_path: nbAbs, target_idx: targetIdx }) + "\n");
  });
}

/** Async notebook tool backed by a persistent stateful Jupyter kernel per working directory (A-064). */
export async function runNotebookToolAsync(
  input: NotebookInput,
  root = lockedRepo().path,
): Promise<string> {
  if (input.action !== "execute") return runNotebookTool(input, root);
  const loc = resolveLockedPath(input.path, root);
  if (!loc) return "Rejected: path must stay inside the locked repo.";
  if (!loc.clean.endsWith(".ipynb")) return "Rejected: target file must end with .ipynb.";
  if (!existsSync(loc.abs)) return `Notebook not found: ${loc.clean}`;
  const idx = input.cellIndex != null ? Math.floor(Number(input.cellIndex)) : -1;
  const pythonBin = process.platform === "win32" ? "python" : "python3";
  try {
    return await execInPersistentKernel(dirname(loc.abs), loc.abs, idx, pythonBin);
  } catch {
    resetNotebookKernel(dirname(loc.abs));
    try {
      const { stdout, stderr } = await execFileAsync(
        pythonBin,
        ["-c", JUPYTER_EXEC_PY, loc.abs, String(idx)],
        { cwd: dirname(loc.abs), timeout: 45_000, windowsHide: true },
      );
      return (stdout || stderr || "Executed.").trim().slice(0, 12_000);
    } catch (err) {
      return `Notebook execution failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
}
