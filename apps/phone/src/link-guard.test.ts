import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM browser module
import { isLoopbackUrl } from "../www/link-guard.js";
// @ts-expect-error plain ESM browser module
import { renderRichMarkdown } from "../www/rich-markdown.js";

describe("localhost links from the PC are not offered on the phone (Antigravity 1.6.1)", () => {
  it("recognizes loopback URLs only", () => {
    expect(isLoopbackUrl("http://localhost:5173/")).toBe(true);
    expect(isLoopbackUrl("http://127.0.0.1:8080")).toBe(true);
    expect(isLoopbackUrl("http://[::1]:3000/x")).toBe(true);
    expect(isLoopbackUrl("https://localhost.example.com/")).toBe(false);
    expect(isLoopbackUrl("https://example.com/")).toBe(false);
  });

  it("renders a loopback URL as text and keeps real links clickable", () => {
    const html = renderRichMarkdown(
      "Dev server at http://localhost:5173/ and docs at https://example.com/docs",
    );
    expect(html).not.toMatch(/href="http:\/\/localhost/);
    expect(html).toContain("http://localhost:5173/");
    expect(html).toMatch(/href="https:\/\/example\.com\/docs"/);
  });
});
