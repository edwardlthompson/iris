// Repo tools the phone can send as tool_query (A-006, A-008, A-010, A-013, A-015, A-016).
// The host runs each action inside the locked repo. A cell delete and an AST apply change files; the others only read.

export const TOOL_ACTIONS = [
  "notebook_read",
  "notebook_edit_cell",
  "notebook_add_cell",
  "notebook_delete_cell",
  "semantic_search",
  "repo_map",
  "ast_preview",
  "ast_apply",
  "doc_inspect",
  "image_diff",
];

const IDENT = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;
const NOTEBOOK = /\.ipynb$/i;
const SCRIPT = /\.[cm]?[jt]sx?$/i;
const IMAGE = /\.(?:png|jpe?g|gif|bmp|webp)$/i;
const WRITE = new Set(["ast_apply", "notebook_edit_cell", "notebook_add_cell", "notebook_delete_cell"]);

const ok = (query) => ({ ok: true, query });
const fail = (error) => ({ ok: false, error });

/** Checks one form and returns the query it would send, or the reason it cannot be sent. */
export function validateToolQuery(input = {}) {
  const action = input.action;
  if (!TOOL_ACTIONS.includes(action)) return fail("Pick an action.");
  const path = String(input.path ?? "").trim();
  const text = (value) => String(value ?? "").trim();
  switch (action) {
    case "repo_map":
      return ok({ action });
    case "semantic_search": {
      const query = text(input.query);
      if (!query) return fail("Enter a search query.");
      if (query.length > 200) return fail("Keep the query under 200 characters.");
      return ok({ action, query });
    }
    case "notebook_read":
    case "notebook_edit_cell":
    case "notebook_add_cell":
    case "notebook_delete_cell":
      return validateNotebook(action, path, input);
    case "ast_preview":
    case "ast_apply": {
      if (!SCRIPT.test(path)) return fail("The AST rewrite works on TypeScript and JavaScript files.");
      const callee = text(input.callee);
      const replacement = text(input.replacement);
      if (!IDENT.test(callee)) return fail("Callee must be a plain name such as console.log.");
      if (!IDENT.test(replacement)) return fail("Replacement must be a plain name such as logger.info.");
      return ok({ action, path, callee, replacement });
    }
    case "doc_inspect":
      if (!path) return fail("Enter a file path.");
      return ok({ action, path });
    case "image_diff": {
      const comparePath = text(input.comparePath);
      if (!IMAGE.test(path) || !IMAGE.test(comparePath)) {
        return fail("Image diff needs two image files (png, jpg, gif, bmp or webp).");
      }
      return ok({ action, path, comparePath });
    }
    default:
      return fail("Pick an action.");
  }
}

function validateNotebook(action, path, input) {
  if (!NOTEBOOK.test(path)) return fail("Enter a notebook path ending in .ipynb.");
  if (action === "notebook_read") return ok({ action, path });
  const cellText = String(input.cellIndex ?? "").trim();
  if (action === "notebook_add_cell") {
    const query = {
      action,
      path,
      cellType: input.cellType === "markdown" ? "markdown" : "code",
      source: String(input.source ?? ""),
    };
    if (cellText !== "") {
      const index = toIndex(cellText);
      if (index === null) return fail("Enter a cell number.");
      query.cellIndex = index;
    }
    return ok(query);
  }
  const index = toIndex(cellText);
  if (index === null) return fail("Enter a cell number.");
  if (action === "notebook_delete_cell") return ok({ action, path, cellIndex: index });
  return ok({ action, path, cellIndex: index, source: String(input.source ?? "") });
}

/** A whole number, zero or more. Anything else, including a sign or a decimal point, is refused. */
function toIndex(text) {
  return /^\d+$/.test(text) ? Number(text) : null;
}

/** The message the socket sends for a query. */
export function buildToolQueryMessage(query) {
  return { type: "tool_query", ...query };
}

/** Two previews are the same rewrite when their file and both names match. Apply is enabled only for the previewed rewrite. */
export function astKey(query) {
  return JSON.stringify([query.path, query.callee, query.replacement]);
}

/** A preview reply starts with "Preview:"; a written rewrite does not. */
export function isAstPreviewText(text) {
  return /^Preview: /.test(String(text || ""));
}

export function isWriteAction(action) {
  return WRITE.has(action);
}

/** Deleting a cell asks the owner first, because the notebook file is rewritten at once. */
export function needsConfirm(action) {
  return action === "notebook_delete_cell";
}
