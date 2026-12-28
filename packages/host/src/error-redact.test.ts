import { describe, expect, it } from "vitest";
import { redactDiagnostic } from "./error-redact.js";

// Built at runtime, so no token-shaped literal sits in the repository.
const token = `ghp_${"a".repeat(36)}`;
const key = `sk-${"b".repeat(24)}`;

describe("redactDiagnostic", () => {
  it("removes access tokens and API keys", () => {
    const out = redactDiagnostic(`push failed with ${token} and key ${key}`);
    expect(out).toBe("push failed with <redacted-secret> and key <redacted-secret>");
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
    expect(redactDiagnostic("GET /v1/live?api_key=abc123&session=sess99&sig=deadbeef&ok=1")).toBe(
      "GET /v1/live?api_key=<redacted-secret>&session=<redacted-secret>&sig=<redacted-secret>&ok=1",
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

  it("replaces the exact home folder the host knows about", () => {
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
