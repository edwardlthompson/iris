import { describe, expect, it } from "vitest";
import { exportReplyArtifact } from "./artifact-export.js";

describe("P1-6 artifact export", () => {
  it("exports markdown tables to CSV and HTML", async () => {
    const csv = await exportReplyArtifact({
      format: "csv",
      title: "Report",
      content: "| Name | Score |\n| --- | --- |\n| Alice | 95 |\n",
    });
    expect(csv.ok).toBe(true);
    expect(Buffer.from(csv.dataBase64, "base64").toString("utf8")).toContain('"Alice","95"');

    const html = await exportReplyArtifact({
      format: "html",
      title: "Report",
      content: "Hello world",
    });
    expect(html.ok).toBe(true);
    expect(Buffer.from(html.dataBase64, "base64").toString("utf8")).toContain("<h1>Report</h1>");
  });
});
