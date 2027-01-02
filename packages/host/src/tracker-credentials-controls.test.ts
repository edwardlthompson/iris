import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleCodeExtraMessage } from "./control-code-extras.js";

const TOKEN = "jira-control-secret-7777";

describe("tracker credential controls (FU-03)", () => {
  let home: string;
  let previousHome: string | undefined;

  beforeEach(() => {
    previousHome = process.env.IRIS_HOME;
    home = mkdtempSync(join(tmpdir(), "iris-tracker-cred-"));
    process.env.IRIS_HOME = home;
  });

  afterEach(() => {
    if (previousHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = previousHome;
    rmSync(home, { recursive: true, force: true });
  });

  async function run(
    msg: { type: string } & Record<string, unknown>,
  ): Promise<Array<Record<string, unknown>>> {
    const sent: Array<Record<string, unknown>> = [];
    await handleCodeExtraMessage(msg, (m) => sent.push(m as Record<string, unknown>), {
      root: home,
    });
    return sent;
  }

  it("reports that nothing is set when no connectors file exists", async () => {
    const [reply] = await run({ type: "tracker_credentials_status" });
    expect(reply).toMatchObject({
      type: "tracker_credentials_status_result",
      jira: { configured: false, baseUrl: "" },
      linear: { configured: false },
      slack: { configured: false, channel: "" },
    });
  });

  it("refuses a Jira site that is not https, and echoes no token", async () => {
    const [reply] = await run({
      type: "tracker_credentials_save",
      source: "jira",
      fields: { baseUrl: "http://team.example.net", email: "me@example.net", apiToken: TOKEN },
    });
    expect(reply).toMatchObject({ type: "tracker_credentials_save_result", ok: false });
    expect(JSON.stringify(reply)).not.toContain(TOKEN);
    expect(existsSync(join(home, "connectors.json"))).toBe(false);
  });

  it("saves Jira encrypted at rest, shows only the site, and clears on request", async () => {
    const [saved] = await run({
      type: "tracker_credentials_save",
      source: "jira",
      fields: { baseUrl: "https://team.example.net", email: "me@example.net", apiToken: TOKEN },
    });
    expect(saved).toMatchObject({
      type: "tracker_credentials_save_result",
      ok: true,
      status: { jira: { configured: true, baseUrl: "https://team.example.net" } },
    });
    expect(JSON.stringify(saved)).not.toContain(TOKEN);

    const onDisk = readFileSync(join(home, "connectors.json"), "utf8");
    expect(onDisk).not.toContain(TOKEN);
    expect(onDisk).not.toContain("team.example.net");

    const [status] = await run({ type: "tracker_credentials_status" });
    expect(status).toMatchObject({
      jira: { configured: true, baseUrl: "https://team.example.net" },
    });
    expect(JSON.stringify(status)).not.toContain(TOKEN);

    const [cleared] = await run({ type: "tracker_credentials_save", source: "jira", clear: true });
    expect(cleared).toMatchObject({ ok: true, status: { jira: { configured: false } } });
  });
});
