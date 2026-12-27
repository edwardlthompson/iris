import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const ORIGIN = "http://127.0.0.1:8787";

type Listener = (event: unknown) => void;

/** Runs sw.js against stub worker globals and returns the listeners it registered. */
function loadWorker(): Map<string, Listener> {
  const listeners = new Map<string, Listener>();
  const self = {
    registration: { scope: `${ORIGIN}/` },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    skipWaiting: () => Promise.resolve(),
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () => Promise.resolve([]),
      openWindow: () => Promise.resolve(),
    },
  };
  const caches = {
    open: () => Promise.resolve({ addAll: () => Promise.resolve(), put: () => Promise.resolve() }),
    keys: () => Promise.resolve([]),
    delete: () => Promise.resolve(true),
    match: () => Promise.resolve(undefined),
  };
  class Request {
    url: string;
    method: string;
    constructor(url: string) {
      this.url = url;
      this.method = "GET";
    }
  }
  const sandbox = {
    self,
    caches,
    fetch: () => Promise.resolve(undefined),
    Request,
    URL,
    Promise,
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(www, "sw.js"), "utf8"), sandbox, { filename: "sw.js" });
  return listeners;
}

/** Dispatches one fetch event and reports whether the worker answered it itself (respondWith). */
function answersFetch(
  listeners: Map<string, Listener>,
  url: string,
  mode: string,
  method = "GET",
): boolean {
  let answered = false;
  listeners.get("fetch")?.({
    request: { url, method, mode },
    respondWith: () => {
      answered = true;
    },
  });
  return answered;
}

describe("service worker fetch handling", () => {
  it("leaves scripts, styles and the pairing record to the browser", () => {
    const worker = loadWorker();
    const requests: Array<[string, string]> = [
      ["/boot.js?v=93", "no-cors"],
      ["/css/themes.css?v=85", "no-cors"],
      ["/shell.js", "no-cors"],
      ["/pair-code.json?t=1", "cors"],
    ];
    for (const [path, mode] of requests) {
      expect(answersFetch(worker, `${ORIGIN}${path}`, mode), path).toBe(false);
    }
  });

  it("keeps network-first handling for page navigations", () => {
    expect(answersFetch(loadWorker(), `${ORIGIN}/`, "navigate")).toBe(true);
  });

  it("leaves non-GET requests alone", () => {
    expect(answersFetch(loadWorker(), `${ORIGIN}/api/send`, "cors", "POST")).toBe(false);
  });

  it("keeps the notification tap handler", () => {
    expect(loadWorker().has("notificationclick")).toBe(true);
  });
});
