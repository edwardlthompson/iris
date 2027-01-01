import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchLiveIcsEvents } from "./connectors/ics.js";
import { checkRoutineInput } from "./triggers/routines.js";
import { connectorActionApprovalKind } from "./approval-ladder.js";
import { decryptAtRest, encryptAtRest } from "./at-rest-crypto.js";
import { createAllHostedImageEngines, HOSTED_IMAGE_SPECS } from "@iris/pool";
import { extractComfyWorkflowInputs } from "./image-studio-pro.js";
import { buildZipBuffer } from "./zip-builder.js";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length) {
    try {
      rmSync(tempDirs.pop()!, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe("GAP_LIST B-E completion features", () => {
  it("B-052 & C-016 fetches live ICS events and validates calendar routine triggers", async () => {
    const now = Date.parse("2026-12-15T18:00:00Z");
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "SUMMARY:Standup",
      "DTSTART:20261215T181500Z",
      "DTEND:20261215T183000Z",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const fakeFetch = (async () => new Response(ics, { status: 200 })) as unknown as typeof fetch;
    const events = await fetchLiveIcsEvents("https://cal.example.com/feed.ics", 30, now, fakeFetch);
    expect(events.length).toBe(1);
    expect(events[0]!.summary).toBe("Standup");
    expect(
      checkRoutineInput({
        botId: "b1",
        name: "Cal Reminder",
        prompt: "Prep notes",
        trigger: { kind: "calendar", icsUrl: "https://cal.example.com/feed.ics", leadMinutes: 15 },
      }),
    ).toBeNull();
  });

  it("B-056 classifies connector actions for approval rules", () => {
    expect(connectorActionApprovalKind("read_messages")).toBe("read");
    expect(connectorActionApprovalKind("draft_reply")).toBe("edit");
    expect(connectorActionApprovalKind("delete_event")).toBe("delete");
    expect(connectorActionApprovalKind("send_email")).toBe("other");
  });

  it("D-032 encrypts and decrypts sensitive payloads at rest", () => {
    const prev = process.env.IRIS_HOME;
    const dir = mkdtempSync(join(tmpdir(), "iris-crypto-"));
    tempDirs.push(dir);
    process.env.IRIS_HOME = dir;
    try {
      const cipher = encryptAtRest("super-secret-token");
      expect(cipher.startsWith("iris-enc-v1:")).toBe(true);
      expect(decryptAtRest(cipher)).toBe("super-secret-token");
      expect(decryptAtRest("plain-text")).toBe("plain-text");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
    }
  });

  it("E-010..E-017 registers all 8 hosted image engines", async () => {
    const engines = createAllHostedImageEngines();
    expect(engines.length).toBe(8);
    expect(HOSTED_IMAGE_SPECS.map((s) => s.id)).toEqual([
      "gemini-imagen",
      "grok-imagine",
      "ideogram",
      "recraft",
      "krea",
      "leonardo",
      "firefly",
      "flux-hosted",
    ]);
  });

  it("E-061 extracts editable scalar inputs from ComfyUI workflow JSON", () => {
    const wf = JSON.stringify({
      "3": { class_type: "KSampler", inputs: { steps: 28, cfg: 7.5, sampler_name: "euler" } },
    });
    const inputs = extractComfyWorkflowInputs(wf);
    expect(inputs.length).toBe(3);
    expect(inputs[0]).toMatchObject({
      nodeId: "3",
      title: "KSampler",
      inputName: "steps",
      value: 28,
    });
  });

  it("E-066 builds a valid ZIP archive buffer", () => {
    const zip = buildZipBuffer([{ name: "img1.png", data: Buffer.from("PNGDATA") }]);
    expect(zip.subarray(0, 4).toString("hex")).toBe("504b0304");
    expect(zip.includes(Buffer.from("img1.png"))).toBe(true);
  });
});
