import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Team steering (GAP-11, decision TS-1): the inbound webhook listener opens a network port that can start runs, so no
// production code may start it until the owner chooses the port and the allowlist. This guard fails when a caller appears,
// and points to the feature doc, so the decision is revisited on purpose.
const SRC = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      out.push(...sourceFiles(path));
    } else if (name.endsWith(".ts") && !name.endsWith(".test.ts") && name !== "inbound-server.ts") {
      out.push(path);
    }
  }
  return out;
}

// Decision TS-2 (FU-07) wires the listener once, behind the owner's inbound.json switch. The only file allowed to
// name the server is inbound-listener.ts, and that file must check the switch and bind to loopback before it listens.
describe("team steering stays behind the owner's switch (GAP-11, TS-1, TS-2)", () => {
  it("the only production file that names the inbound webhook server is inbound-listener.ts", () => {
    const callers = sourceFiles(SRC)
      .filter((file) => /\bstartInboundWebhookServer\b/.test(readFileSync(file, "utf8")))
      .map((file) => file.split(/[\\/]/).pop());
    expect(callers).toEqual(["inbound-listener.ts"]);
  });

  it("that caller checks the owner's switch first, and listens on loopback only", () => {
    const src = readFileSync(join(SRC, "inbound-listener.ts"), "utf8");
    expect(src).toMatch(/if \(!cfg\.enabled\)/);
    expect(src).toMatch(/host: "127\.0\.0\.1"/);
  });
});
