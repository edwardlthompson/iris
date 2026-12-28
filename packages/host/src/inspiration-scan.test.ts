import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildInspirationFeedTargets,
  formatInspirationTodos,
  parseInspirationFile,
} from "./inspiration-scan.js";

describe("inspiration-scan", () => {
  it("parses the real docs/INSPIRATION.md with >150 unique repos and clean categories", () => {
    const md = readFileSync(resolve(process.cwd(), "docs/INSPIRATION.md"), "utf8");
    const entries = parseInspirationFile(md);
    expect(entries.length).toBeGreaterThanOrEqual(150);
    const slugs = new Set(entries.map((e) => e.repo.toLowerCase()));
    expect(slugs.size).toBe(entries.length);
    expect(slugs.has("affaan-m/ecc")).toBe(true);
    expect(slugs.has("worldflowai/everything-claude-code")).toBe(true);
    expect(slugs.has("alexsjones/llmfit")).toBe(true);
    expect(slugs.has("thesysdev/openui")).toBe(true);
    expect(slugs.has("getpaseo/paseo")).toBe(true);
    expect(entries.some((e) => e.category.includes("Model Routing"))).toBe(true);
  });

  it("builds Atom feed targets filtered by status and category", () => {
    const entries = parseInspirationFile(`
## Routing
| \`lm-sys/RouteLLM\` | Apache-2.0 | Adapted | Router | Threshold eval |
| \`maximhq/bifrost\` | Apache-2.0 | Watch | Gateway | Go proxy |
| \`plandex-ai/plandex\` | AGPL-3.0 | Reference | Planning | Sandbox |
`);
    const targets = buildInspirationFeedTargets(entries);
    expect(targets.map((t) => t.repo)).toEqual(["lm-sys/RouteLLM", "maximhq/bifrost"]);
    expect(targets[0]!.url).toBe("https://github.com/lm-sys/RouteLLM/releases.atom");
    const gw = buildInspirationFeedTargets(entries, {
      categoryMatch: "gateway",
      feed: "commits",
    });
    expect(gw.map((t) => t.url)).toEqual(["https://github.com/maximhq/bifrost/commits.atom"]);
  });

  it("formats News Bot todos, escalates Adapted/Dependency to P2, and deduplicates seen URLs", () => {
    const entries = parseInspirationFile(`
## Tooling
| \`affaan-m/ECC\` | MIT | Adapted | Host | Strategic compact |
| \`obra/superpowers\` | MIT | Watch | Skills | TDD flow |
`);
    const lines = formatInspirationTodos(
      entries,
      [
        {
          repo: "affaan-m/ECC",
          tag: "v2.1.0",
          title: "New instinct pruning",
          url: "https://github.com/affaan-m/ECC/releases/tag/v2.1.0",
        },
        {
          repo: "obra/superpowers",
          tag: "v1.4.0",
          url: "https://github.com/obra/superpowers/releases/tag/v1.4.0",
        },
        {
          repo: "unknown/repo",
          tag: "v9.9.9",
          url: "https://github.com/unknown/repo/releases/tag/v9.9.9",
        },
      ],
      "already seen https://github.com/obra/superpowers/releases/tag/v1.4.0 in inbox",
    );
    expect(lines).toEqual([
      "- [ ] Review `affaan-m/ECC` (v2.1.0: New instinct pruning) for Host parity — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/affaan-m/ECC/releases/tag/v2.1.0",
    ]);
  });
});
