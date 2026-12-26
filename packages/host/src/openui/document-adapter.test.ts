import { describe, expect, it } from "vitest";
import { htmlDocumentToOpenUI } from "./document-adapter.js";

describe("create_document html -> OpenUI adapter (S87-21)", () => {
  it("converts an html document into an OpenUI Card tree while keeping html format and markdown", () => {
    const out = htmlDocumentToOpenUI({
      kind: "html",
      title: "Quarterly Report",
      blocks: [
        { type: "heading", text: "Highlights" },
        { type: "paragraph", text: "All services healthy." },
        { type: "table", columns: ["Service", "Status"], rows: [["Host", "OK"]] },
        { type: "bullets", items: ["Verify backups"] },
      ],
    });
    expect(out.keepHtmlFile).toBe(true);
    expect(out.openui).toContain('root = Card("Quarterly Report", [b1, b2, b3, b4])');
    expect(out.openui).toContain('b3 = Table(["Service","Status"], [["Host","OK"]])');
    expect(out.markdown).toContain("# Quarterly Report");
    expect(out.markdown).toContain("All services healthy.");
    expect(out.markdown).toContain("| Host | OK |");
  });
});
