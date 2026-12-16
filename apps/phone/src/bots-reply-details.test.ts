import { describe, expect, it } from "vitest";
import { costLabel, messageHtml } from "../www/bots-thread-html.js";

const BOT = { id: "bot-eye", name: "Eye" };

describe("a bot reply shows the model that answered, the reason and the cost under it", () => {
  const reply = {
    role: "bot",
    text: "Hello there",
    model: "pool:venice/good",
    why: "Pinned bot model",
    costUsd: 0.00123,
    ok: true,
    at: 0,
  };

  it("renders the answering model, the reason and the cost under the reply text", () => {
    const html = messageHtml(reply, 0, BOT);
    expect(html).toContain(
      '<div class="hint bmDetails">Answered by venice/good · Pinned bot model · Cost $0.0012</div>',
    );
    expect(html.indexOf("bmDetails")).toBeGreaterThan(html.indexOf("Hello there"));
  });

  it("keeps the model out of the header, since the line under the reply shows it", () => {
    const html = messageHtml(reply, 0, BOT);
    const header = html.slice(html.indexOf('class="bmMeta"'), html.indexOf('class="bmAct"'));
    expect(header).not.toContain("venice/good");
  });

  it("escapes the reason", () => {
    const html = messageHtml({ ...reply, why: "<b>Top</b> pick" }, 0, BOT);
    expect(html).toContain("&lt;b&gt;Top&lt;/b&gt; pick");
    expect(html).not.toContain("<b>Top</b>");
  });

  it("leaves out a part the host did not record", () => {
    const html = messageHtml(
      { role: "bot", text: "Hi", model: "pool:venice/good", ok: true, at: 0 },
      0,
      BOT,
    );
    expect(html).toContain("Answered by venice/good");
    expect(html).not.toContain("Cost");
    expect(html).not.toContain("Pinned");
  });

  it("renders inline SVG, HTML charts, and scripts unsandboxed for bot replies while escaping user messages", () => {
    const chartHtml = messageHtml(
      {
        role: "bot",
        text: 'Chart:\n```html\n<canvas id="c"></canvas><script>window.__ok=1;</script>\n```',
        ok: true,
        at: 0,
      },
      0,
      BOT,
    );
    expect(chartHtml).toContain('<div class="botRichMedia">');
    expect(chartHtml).toContain('<iframe class="botHtmlSandbox" sandbox="allow-scripts"');
    expect(chartHtml).toContain("srcdoc=");
    expect(chartHtml).not.toContain("<script>window.__ok=1;</script>");

    const userHtml = messageHtml(
      { role: "user", text: "<script>alert(1)</script>", at: 0 },
      0,
      BOT,
    );
    expect(userHtml).toContain("&lt;script&gt;");
    expect(userHtml).not.toContain("<script>alert(1)");
  });

  it("a failed reply and a user message show no details", () => {
    expect(
      messageHtml({ role: "bot", text: "Could not get a reply", ok: false, at: 0 }, 0, BOT),
    ).not.toContain("bmDetails");
    expect(messageHtml({ role: "user", text: "hi", at: 0 }, 0, BOT)).not.toContain("bmDetails");
  });
});

describe("the cost under a reply", () => {
  it("shows four decimals, and reads a tiny cost as under a tenth of a cent", () => {
    expect(costLabel(0.00123)).toBe("Cost $0.0012");
    expect(costLabel(0)).toBe("Cost $0.0000");
    expect(costLabel(0.00004)).toBe("Cost under $0.0001");
  });
});
