import { buildRepoMap } from "./pool-repomap.js";
import { runNotebookToolAsync, type NotebookAction, type NotebookInput } from "./pool-notebook.js";
import { semanticCodeSearch } from "./pool-semantic.js";
import { inspectDocumentTool } from "./pool-doc-inspect.js";
import { astRewriteTool } from "./pool-ast-rewrite.js";
import { lockedRepo } from "./workspace-lock.js";

type Send = (payload: Record<string, unknown>) => void;

/** The actions the phone's Repo tools sheet may send. Each runs the same function as the bot tool of that name. */
export const TOOL_QUERY_ACTIONS = [
  "notebook_read",
  "notebook_edit_cell",
  "notebook_add_cell",
  "notebook_delete_cell",
  "notebook_execute",
  "semantic_search",
  "repo_map",
  "ast_preview",
  "ast_apply",
  "doc_inspect",
  "image_diff",
] as const;

type ToolQueryAction = (typeof TOOL_QUERY_ACTIONS)[number];

const NOTEBOOK_ACTIONS: Partial<Record<ToolQueryAction, NotebookAction>> = {
  notebook_read: "read",
  notebook_edit_cell: "edit_cell",
  notebook_add_cell: "add_cell",
  notebook_delete_cell: "delete_cell",
  notebook_execute: "execute",
};

const IMAGE = /\.(?:png|jpe?g|gif|bmp|webp)$/i;

/**
 * `tool_query` from the phone: one repo tool inside the locked repo. A notebook write or an AST rewrite changes files,
 * so an AST rewrite without the apply action is only a preview. Returns true when the message was a tool_query,
 * so the control chain stops there.
 */
export async function handleToolQueryMessage(
  msg: { type: string } & Record<string, unknown>,
  send: Send,
  root = lockedRepo().path,
): Promise<boolean> {
  if (msg.type !== "tool_query") return false;
  const text = await runToolQuery(msg, root);
  send({ type: "tool_query_result", text });
  return true;
}

async function runToolQuery(msg: Record<string, unknown>, root: string): Promise<string> {
  const action = TOOL_QUERY_ACTIONS.find((a) => a === msg.action);
  if (!action) return "Unknown tool action.";
  const field = (key: string): string =>
    typeof msg[key] === "string" ? (msg[key] as string).trim() : "";

  if (action === "repo_map")
    return (await buildRepoMap(root).catch(() => "")) || "(no files to map)";
  if (action === "semantic_search") {
    const query = field("query");
    if (!query) return "Enter a search query.";
    return semanticCodeSearch(query, root);
  }

  const path = field("path");
  if (!path) return "A file path is required.";

  const nbAction = NOTEBOOK_ACTIONS[action];
  if (nbAction) {
    const input = notebookInput(nbAction, path, msg);
    if (typeof input === "string") return input;
    return runNotebookToolAsync(input, root);
  }
  if (action === "ast_preview" || action === "ast_apply") {
    return astRewriteTool(
      {
        path,
        callee: field("callee"),
        replacement: field("replacement"),
        apply: action === "ast_apply",
      },
      root,
    );
  }
  if (action === "doc_inspect") return inspectDocumentTool(path, undefined, root);

  // image_diff: both files must be images, checked here so the message names the requirement.
  const comparePath = field("comparePath");
  if (!IMAGE.test(path) || !IMAGE.test(comparePath)) {
    return "Image diff needs two image files (png, jpg, gif, bmp or webp).";
  }
  return inspectDocumentTool(path, comparePath, root);
}

/** Builds the notebook input, or returns the reason it cannot be run. A cell number must be a whole number, zero or more. */
function notebookInput(
  action: NotebookAction,
  path: string,
  msg: Record<string, unknown>,
): NotebookInput | string {
  const cellRaw = String(msg.cellIndex ?? "").trim();
  let cellIndex: number | undefined;
  if (cellRaw !== "") {
    cellIndex = Number(cellRaw);
    if (!Number.isInteger(cellIndex) || cellIndex < 0) return "Enter a cell number.";
  } else if (action === "edit_cell" || action === "delete_cell") {
    return "Enter a cell number.";
  }
  const source = typeof msg.source === "string" ? msg.source : "";
  // exactOptionalPropertyTypes is on, so an optional field is set only when it has a value.
  const input: NotebookInput = { action, path, source };
  if (cellIndex !== undefined) input.cellIndex = cellIndex;
  const kind = msg.cellType;
  if (kind === "markdown" || kind === "code") input.cellType = kind;
  return input;
}
