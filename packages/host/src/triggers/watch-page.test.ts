import { describe, expect, it, vi } from "vitest";
import {
  WATCH_MIN_INTERVAL_MS,
  checkWatchUrl,
  checkWatchedPage,
  fetchPageText,
} from "./watch-page.js";

describe("checkWatchUrl", () => {
  it("accepts a public http or https address", () => {
    expect(checkWatchUrl("https://example.com/news")).toBeNull();
    expect(checkWatchUrl("http://example.org/a?b=1")).toBeNull();
    expect(checkWatchUrl("http://172.32.0.1/")).toBeNull();
  });

  it("refuses other schemes, credentials, and local or private hosts", () => {
    const refused = [
      "not a web address",
      "file:///etc/hosts",
      "ftp://example.com/x",
      "https://user:pw@example.com/",
      "http://localhost:8080/",
      "http://intranet.local/",
      "http://127.0.0.1/",
      "http://10.0.0.5/",
      "http://192.168.1.20/",
      "http://172.20.0.1/",
      "http://169.254.169.254/latest/meta-data",
      "http://0.0.0.0/",
      "http://[::1]/",
      "http://[fd00::1]/",
    ];
    for (const address of refused) {
      expect(checkWatchUrl(address), address).toEqual(expect.any(String));
    }
  });
});

describe("checkWatchedPage", () => {
  const url = "https://example.com/a";

  it("sets the baseline on the first check, and fires only when the content changes", async () => {
    let body = "Hello  world";
    const fetchText = vi.fn(async () => body);
    const first = await checkWatchedPage({}, 0, fetchText, url);
    expect(first).toMatchObject({ checked: true, changed: false });

    body = "Hello world"; // only the spacing differs
    const same = await checkWatchedPage(first.state, WATCH_MIN_INTERVAL_MS, fetchText, url);
    expect(same.changed).toBe(false);

    body = "Hello there";
    const moved = await checkWatchedPage(same.state, 2 * WATCH_MIN_INTERVAL_MS, fetchText, url);
    expect(moved.changed).toBe(true);
  });

  it("does not fetch again within 15 minutes of the last check", async () => {
    const fetchText = vi.fn(async () => "x");
    const first = await checkWatchedPage({}, 0, fetchText, url);
    const soon = await checkWatchedPage(first.state, WATCH_MIN_INTERVAL_MS - 1, fetchText, url);
    expect(soon.checked).toBe(false);
    expect(fetchText).toHaveBeenCalledTimes(1);
  });

  it("reports a failed fetch without firing, and keeps the last hash", async () => {
    const first = await checkWatchedPage({}, 0, async () => "one", url);
    const broken = vi.fn(async () => {
      throw new Error("offline");
    });
    const res = await checkWatchedPage(first.state, WATCH_MIN_INTERVAL_MS, broken, url);
    expect(res).toMatchObject({ checked: true, changed: false, error: "offline" });
    expect(res.state.lastHash).toBe(first.state.lastHash);
  });

  it("refuses a local address without fetching it", async () => {
    const fetchText = vi.fn(async () => "secret");
    const res = await checkWatchedPage({}, 0, fetchText, "http://192.168.0.1/admin");
    expect(fetchText).not.toHaveBeenCalled();
    expect(res.error).toMatch(/private/);
  });
});

describe("fetchPageText", () => {
  it("returns the body of a page that answers OK", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("hi", { status: 200 })),
    );
    await expect(fetchPageText("https://example.com/")).resolves.toBe("hi");
    vi.unstubAllGlobals();
  });

  it("refuses a page that answers with an error status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no", { status: 500 })),
    );
    await expect(fetchPageText("https://example.com/")).rejects.toThrow(/500/);
    vi.unstubAllGlobals();
  });

  it("checks a redirect target before following it", async () => {
    const fetchMock = vi.fn(
      async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchPageText("https://example.com/")).rejects.toThrow(/local|private/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
