import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const html = readFileSync(join(www, "index.html"), "utf8");
const cssB = readFileSync(join(www, "css", "remote-b.css"), "utf8");
const boot = readFileSync(join(www, "boot.js"), "utf8");

describe("Coding Skills collapsible list", () => {
  it("starts collapsed by default without inline display overriding hidden", () => {
    const tag = html.slice(
      html.indexOf('id="chatSkillsList"'),
      html.indexOf(">", html.indexOf('id="chatSkillsList"')),
    );
    expect(tag).toContain("hidden");
    expect(tag).not.toContain("display:flex");
    expect(html).toContain('id="codingSkillsToggle"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="chatSkillsList"');
  });

  it("hides the list cleanly in CSS when collapsed and rotates the chevron when open", () => {
    expect(cssB).toContain("#chatSkillsList[hidden] { display: none; }");
    expect(cssB).toContain("#chatSkillsList { display: flex; flex-wrap: wrap; gap: 6px;");
    expect(cssB).toContain('.csmSkillsToggle[aria-expanded="true"] .csmSkillsChevron');
  });

  it("toggles aria-expanded and hidden and shows the selected/total skill count", () => {
    expect(boot).toContain('getElementById("codingSkillsToggle")?.addEventListener("click"');
    expect(boot).toContain('btn.setAttribute("aria-expanded", "true")');
    expect(boot).toContain('btn.setAttribute("aria-expanded", "false")');
    expect(boot).toContain('getElementById("codingSkillsCount")');
  });
});
