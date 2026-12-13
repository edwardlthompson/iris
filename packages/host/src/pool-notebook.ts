import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { lockedRepo } from "./workspace-lock.js";

export type NotebookAction = "read" | "edit_cell" | "add_cell" | "delete_cell";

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
  return `Unknown notebook action: ${String(input.action)}`;
}
