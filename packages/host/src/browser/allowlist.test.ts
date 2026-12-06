import { describe, expect, it } from "vitest";
import { browseRefusal, hostAllowed, parseDomainAllowlist, requestAllowed } from "./allowlist.js";

describe("parseDomainAllowlist", () => {
  it("takes bare host names, one per line or comma, and drops a leading wildcard", () => {
    expect(parseDomainAllowlist("Example.com\n*.docs.example.org, news.example.net")).toEqual({
      domains: ["example.com", "docs.example.org", "news.example.net"],
      rejected: [],
    });
  });

  it("rejects anything that is not a bare host name", () => {
    const out = parseDomainAllowlist(
      "https://example.com\nexample.com/path\nlocalhost\n10.0.0.1\nuser@example.com",
    );
    expect(out.domains).toEqual([]);
    expect(out.rejected).toEqual([
      "https://example.com",
      "example.com/path",
      "localhost",
      "10.0.0.1",
      "user@example.com",
    ]);
  });
});

describe("hostAllowed", () => {
  it("covers the listed host and its subdomains, and nothing that only ends the same way", () => {
    expect(hostAllowed("example.com", ["example.com"])).toBe(true);
    expect(hostAllowed("www.example.com", ["example.com"])).toBe(true);
    expect(hostAllowed("notexample.com", ["example.com"])).toBe(false);
    expect(hostAllowed("example.com.evil.net", ["example.com"])).toBe(false);
  });
});

describe("browseRefusal", () => {
  const domains = ["example.com"];

  it("opens a page on the allowlist, and on its subdomains", () => {
    expect(browseRefusal("https://example.com/a", domains)).toBeNull();
    expect(browseRefusal("https://www.example.com/a", domains)).toBeNull();
  });

  it("refuses a page outside the allowlist, including look-alike hosts", () => {
    expect(browseRefusal("https://other.org/", domains)).toMatch(/allowlist/);
    expect(browseRefusal("https://notexample.com/", domains)).toMatch(/allowlist/);
    expect(browseRefusal("https://example.com.evil.net/", domains)).toMatch(/allowlist/);
  });

  it("refuses a non-public address even when its host is listed", () => {
    expect(browseRefusal("http://127.0.0.1/", ["127.0.0.1"])).not.toBeNull();
    expect(browseRefusal("http://localhost/", ["localhost"])).not.toBeNull();
    expect(browseRefusal("ftp://example.com/", domains)).not.toBeNull();
    expect(browseRefusal("https://user:pw@example.com/", domains)).not.toBeNull();
  });
});

describe("requestAllowed", () => {
  it("lets a page load its own hosts and data URLs, and blocks other hosts and local files", () => {
    expect(requestAllowed("data:image/png;base64,AAAA", ["example.com"])).toBe(true);
    expect(requestAllowed("https://cdn.example.com/x.js", ["example.com"])).toBe(true);
    expect(requestAllowed("https://tracker.net/p.gif", ["example.com"])).toBe(false);
    expect(requestAllowed("file:///C:/secret.txt", ["example.com"])).toBe(false);
  });
});
