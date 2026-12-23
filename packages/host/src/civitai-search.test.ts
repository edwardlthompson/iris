import { afterEach, describe, expect, it, vi } from "vitest";
import { searchCivitaiModels } from "./image-studio-pro.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("searchCivitaiModels", () => {
  it("asks Civitai for NSFW models as well: Iris does not hide results by default", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    });
    await searchCivitaiModels("anime style");
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/[?&]nsfw=true(&|$)/);
  });

  it("still lets a caller ask for Civitai's SFW results only", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    });
    await searchCivitaiModels("anime style", "LORA", { nsfw: false });
    expect(urls[0]).toMatch(/[?&]nsfw=false(&|$)/);
  });
});
