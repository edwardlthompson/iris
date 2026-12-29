import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ERROR_LOG_KEY,
  ERROR_LOG_MAX,
  ISSUE_REPO,
  installErrorCapture,
  issueBody,
  issueTitle,
  issueUrl,
  makeErrorEntry,
  markBannerSeen,
  pendingBannerEntry,
  readErrorLog,
  redactDiagnostic,
  reportPreview,
  saveErrorEntry,
} from "../www/error-report.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (file: string) => readFileSync(join(www, file), "utf8");

// Built at runtime, so no token-shaped literal sits in the repository.
const token = `ghp_${"a".repeat(36)}`;
const key = `sk-${"b".repeat(24)}`;

/** An in-memory stand-in for localStorage. */
function memoryStorage(failWrites = false) {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      if (failWrites) throw new Error("quota");
      data.set(k, String(v));
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

/** A minimal window: collects the listeners the capture installs, so a test can fire them. */
function fakeTarget() {
  const listeners: Record<string, Array<(event: unknown) => void>> = {};
  return {
    listeners,
    addEventListener(type: string, fn: (event: unknown) => void) {
      (listeners[type] ??= []).push(fn);
    },
  };
}

// The same samples as packages/host/src/error-redact.test.ts, with the same expected output.
describe("redacting what a report carries", () => {
  it("removes access tokens and API keys, and keeps the words around them", () => {
    expect(redactDiagnostic(`push failed with ${token} and key ${key}`)).toBe(
      "push failed with <redacted-secret> and key <redacted-secret>",
    );
  });

  it("removes the value of a secret and keeps the words around it", () => {
    const sample = "abcd1234efgh5678";
    expect(redactDiagnostic(`request failed: token=${sample} retry`)).toBe(
      "request failed: <redacted-secret> retry",
    );
    expect(redactDiagnostic("password=hunter22xyz")).toBe("<redacted-secret>");
    expect(redactDiagnostic("Authorization: Bearer abcdefghijklmnop")).toBe("<redacted-secret>");
  });

  it("removes the user's folder name and email addresses", () => {
    expect(redactDiagnostic("at C:\\Users\\Ada\\Iris\\x.ts:4")).toBe(
      "at <redacted-home>Iris\\x.ts:4",
    );
    expect(redactDiagnostic("at /home/ada/app/x.js")).toBe("at <redacted-home>/app/x.js");
    expect(redactDiagnostic("mail ada@example.com now")).toBe("mail <redacted-email> now");
  });

  it("removes network addresses and secrets passed in a URL", () => {
    expect(redactDiagnostic("connect to 192.168.1.5:8787 failed")).toBe(
      "connect to <redacted-ip>:8787 failed",
    );
    expect(redactDiagnostic("GET /pair?code=123456&x=1")).toBe(
      "GET /pair?code=<redacted-secret>&x=1",
    );
    expect(redactDiagnostic("Failed: fe80:0:0:0:1234:5678:9abc:def0")).toBe(
      "Failed: <redacted-ip>",
    );
  });

  it("removes JWTs, AWS key ids and PEM private keys", () => {
    expect(redactDiagnostic("auth eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl ok")).toBe(
      "auth <redacted-secret> ok",
    );
    const aws = "AKIA" + "ABCDEFGHIJKLMNOP";
    expect(redactDiagnostic(`key ${aws} end`)).toBe("key <redacted-secret> end");
    const type = "PRIVATE KEY";
    const pem = `-----BEGIN RSA ${type}-----\nMIIBOgIBAAJBAK\n-----END RSA ${type}-----`;
    expect(redactDiagnostic(`before ${pem} after`)).toBe("before <redacted-secret> after");
  });

  it("replaces the exact home folder when it is given", () => {
    expect(redactDiagnostic("at C:\\Users\\edwar\\Iris\\x.ts", "C:\\Users\\edwar")).toBe(
      "at <redacted-home>\\Iris\\x.ts",
    );
  });

  it("leaves ordinary error text alone", () => {
    for (const text of [
      "Cannot read properties of undefined (reading 'length')",
      "tokenizer failed",
      "risk-assessment",
    ]) {
      expect(redactDiagnostic(text)).toBe(text);
    }
  });
});

describe("entries kept on the phone", () => {
  it("makes a redacted entry and rejects an empty message", () => {
    const entry = makeErrorEntry({
      message: "boom C:\\Users\\Ada\\x",
      stack: "at C:\\Users\\Ada\\x:3",
      kind: "crash",
    });
    expect(entry).toMatchObject({ kind: "crash", message: "boom <redacted-home>x" });
    expect(entry?.stack).not.toContain("Ada");
    expect(makeErrorEntry({ message: "   " })).toBeNull();
  });

  it("keeps only the newest entries", () => {
    const storage = memoryStorage();
    for (let i = 0; i < ERROR_LOG_MAX + 5; i++)
      saveErrorEntry(storage, makeErrorEntry({ message: `e${i}` }));
    const list = readErrorLog(storage);
    expect(list).toHaveLength(ERROR_LOG_MAX);
    expect(list.at(-1)?.message).toBe(`e${ERROR_LOG_MAX + 4}`);
  });

  it("reads a damaged log as empty", () => {
    const storage = memoryStorage();
    storage.setItem(ERROR_LOG_KEY, "not json");
    expect(readErrorLog(storage)).toEqual([]);
  });

  it("does not break when storage refuses a write", () => {
    const storage = memoryStorage(true);
    const entry = makeErrorEntry({ message: "still here" });
    expect(() => saveErrorEntry(storage, entry)).not.toThrow();
  });
});

describe("the error banner", () => {
  it("shows the newest unseen entry until it is marked seen", () => {
    const storage = memoryStorage();
    const entry = makeErrorEntry({ message: "boom", now: new Date("2026-01-01T00:00:00Z") });
    saveErrorEntry(storage, entry);
    expect(pendingBannerEntry(storage)?.message).toBe("boom");
    markBannerSeen(storage, entry);
    expect(pendingBannerEntry(storage)).toBeNull();
  });
});

describe("capturing errors on the phone", () => {
  it("saves window errors and unhandled rejections, with the file name and no host address", () => {
    const storage = memoryStorage();
    const target = fakeTarget();
    const seen: string[] = [];
    let clock = 0;
    installErrorCapture({
      target: target as unknown as Window,
      storage,
      version: "0.5.1",
      platform: "Win32",
      onCaptured: (e) => seen.push((e as { message: string }).message),
      now: () => new Date(Date.UTC(2026, 0, 1) + clock),
    });
    target.listeners.error?.[0]?.({
      message: "Boom",
      error: { stack: "Error: Boom\n    at x" },
      filename: "http://192.168.1.5:8787/boot.js",
      lineno: 12,
    });
    clock += 10_000;
    target.listeners.unhandledrejection?.[0]?.({ reason: new Error("nope") });

    const list = readErrorLog(storage);
    expect(list.map((e) => e.kind)).toEqual(["crash", "crash"]);
    expect(list[0]?.where).toBe("boot.js:12");
    expect(JSON.stringify(list)).not.toContain("192.168");
    expect(list[0]?.version).toBe("0.5.1");
    expect(seen).toEqual(["Boom", "nope"]);
  });

  it("drops a repeat of the same message within two seconds", () => {
    const storage = memoryStorage();
    const target = fakeTarget();
    installErrorCapture({ target: target as unknown as Window, storage, now: () => new Date(0) });
    target.listeners.error?.[0]?.({ message: "loop" });
    target.listeners.error?.[0]?.({ message: "loop" });
    expect(readErrorLog(storage)).toHaveLength(1);
  });
});

describe("the GitHub issue", () => {
  it("builds a prefilled new-issue link for the project, with no token in it", () => {
    const url = issueUrl({ title: "[phone] x", body: "a&b #1" });
    expect(url.startsWith(`https://github.com/${ISSUE_REPO}/issues/new?title=`)).toBe(true);
    expect(url).not.toMatch(/token|ghp_/i);
    expect(new URL(url).searchParams.get("body")).toBe("a&b #1");
  });

  it("pastes what the user wrote and the newest errors, in a well-formed body", () => {
    const entries = ["oldest", "second", "third", "newest"].map((message) =>
      makeErrorEntry({ message }),
    );
    const body = issueBody({
      description: "I tapped Save",
      entries,
      version: "0.5.1",
      platform: "Win32",
    });
    expect(body).toContain("I tapped Save");
    expect(body).toContain("App: 0.5.1");
    expect(body).toContain("newest");
    expect(body).not.toContain("oldest");
    expect((body.match(/```/g) ?? []).length % 2).toBe(0);
  });

  it("redacts what the user typed, not only the saved errors", () => {
    const body = issueBody({ description: `Save failed with ${key}`, version: "0.5.1" });
    expect(body).not.toContain(key);
    expect(body).toContain("Save failed with <redacted-secret>");
  });

  it("keeps a long body under the link limit and still closes its code block", () => {
    const long = makeErrorEntry({
      message: "x".repeat(900),
      stack: Array(40).fill("at frame (file.js:1)").join("\n"),
    });
    const body = issueBody({
      description: "d".repeat(1500),
      entries: [long, long, long],
      version: "0.5.1",
      platform: "p".repeat(120),
    });
    expect(body.length).toBeLessThanOrEqual(3000);
    expect(body.endsWith("```")).toBe(true);
    expect((body.match(/```/g) ?? []).length).toBe(2);
  });

  it("keeps a backtick run in an error message from closing the block early", () => {
    const body = issueBody({
      entries: [makeErrorEntry({ message: "bad ``` token" })],
      version: "0.5.1",
    });
    expect((body.match(/```/g) ?? []).length).toBe(2);
    expect(body).toContain("bad ''' token");
  });

  it("titles the issue from the description, or from the latest error", () => {
    expect(issueTitle(null, "Save does nothing")).toBe("[phone] Save does nothing");
    expect(issueTitle(makeErrorEntry({ message: "boom" }), "")).toBe("[phone] boom");
  });
});

describe("what the report sheet shows", () => {
  it("shows the title and body the GitHub button opens, with secrets and paths removed", () => {
    const sample = "abcd1234efgh5678";
    const preview = reportPreview({
      description: `Clicked Save, token=${sample}`,
      entries: [makeErrorEntry({ message: "boom C:\\Users\\Ada\\x" })],
      version: "0.5.1",
      platform: "Win32",
    });
    expect(preview.title).toBe("[phone] Clicked Save, <redacted-secret>");
    expect(preview.text).toBe(`${preview.title}\n\n${preview.body}`);
    expect(preview.body).toContain("boom <redacted-home>x");
    expect(preview.text).not.toContain("Ada");
    expect(preview.text).not.toContain(sample);
  });
});

describe("the report entry points stay in place", () => {
  it("puts the banner and its buttons in the page", () => {
    const html = read("index.html");
    expect(html).toContain('id="errorBanner"');
    expect(html).toContain('id="errorBannerReport"');
    expect(html).toContain('id="errorBannerDismiss"');
  });

  it("offers Report an error in the menu and opens the sheet from it", () => {
    // The menu row is built by menuRowHtml, which writes data-act from its act argument.
    expect(read("shell.js")).toContain('act: "report"');
    expect(read("shell.js")).toContain('dispatchEvent(new CustomEvent("iris:report-error"))');
    expect(read("boot.js")).toContain('addEventListener("iris:report-error"');
  });

  it("installs the capture early and sends errors to the host as client_error", () => {
    const boot = read("boot.js");
    expect(boot).toContain("installErrorCapture({");
    expect(boot).toContain('type: "client_error"');
  });

  it("precaches the report modules so the report works offline", () => {
    const sw = read("sw.js");
    expect(sw).toContain('"./error-report.js"');
    expect(sw).toContain('"./error-report-ui.js"');
  });

  it("shows what will be sent as text, not markup", () => {
    const ui = read("error-report-ui.js");
    expect(ui).toContain('id="errReportPreview"');
    expect(ui).toContain("preview.textContent = compose().text");
  });
});
