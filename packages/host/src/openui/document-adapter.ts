/**
 * Route `create_document` HTML specs through an OpenUI Lang 1.0 tree while preserving
 * the HTML file format for one release (S87-21, Section 6 default).
 */
export type DocBlock =
  | { type: "heading"; text: string; level?: number }
  | { type: "paragraph"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "table"; columns: string[]; rows: (string | number)[][] }
  | { type: "code"; code: string; language?: string };

export type HtmlDocInput = {
  kind: "html";
  title: string;
  blocks?: DocBlock[] | undefined;
};

export type OpenUIDocResult = {
  kind: "html";
  keepHtmlFile: true;
  openui: string;
  markdown: string;
};

const q = (s: unknown): string => JSON.stringify(String(s ?? ""));

/** Convert a `create_document` HTML payload into an OpenUI `Card` tree + mandatory markdown. */
export function htmlDocumentToOpenUI(doc: HtmlDocInput): OpenUIDocResult {
  const blocks = doc.blocks ?? [];
  const defs: string[] = [];
  const refs: string[] = [];
  const mdLines: string[] = [`# ${doc.title}`];

  blocks.forEach((b, i) => {
    const id = `b${i + 1}`;
    refs.push(id);
    if (b.type === "heading") {
      defs.push(`${id} = Text(${q(b.text)}, "heading")`);
      mdLines.push(`\n## ${b.text}`);
    } else if (b.type === "paragraph") {
      defs.push(`${id} = Text(${q(b.text)}, "body")`);
      mdLines.push(`\n${b.text}`);
    } else if (b.type === "bullets") {
      const items = b.items.map((label) => ({ label, done: false }));
      defs.push(`${id} = TaskList(${JSON.stringify(items)})`);
      mdLines.push(`\n${b.items.map((it) => `- ${it}`).join("\n")}`);
    } else if (b.type === "table") {
      const rows = b.rows.map((r) => r.map((c) => String(c ?? "")));
      defs.push(`${id} = Table(${JSON.stringify(b.columns)}, ${JSON.stringify(rows)})`);
      mdLines.push(
        `\n| ${b.columns.join(" | ")} |\n| ${b.columns.map(() => "---").join(" | ")} |\n${rows
          .map((r) => `| ${r.join(" | ")} |`)
          .join("\n")}`,
      );
    } else {
      defs.push(`${id} = CodeBlock(${q(b.code)}, ${q(b.language ?? "text")})`);
      mdLines.push(`\n\`\`\`${b.language ?? ""}\n${b.code}\n\`\`\``);
    }
  });

  const openui = [`root = Card(${q(doc.title)}, [${refs.join(", ")}])`, ...defs].join("\n");
  return {
    kind: "html",
    keepHtmlFile: true,
    openui,
    markdown: mdLines.join("\n"),
  };
}
