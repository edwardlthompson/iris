import { describe, expect, it } from "vitest";
import { legsListHtml, localRowHtml, localSortChipsHtml } from "../www/legs-list-model.js";

const local = (over: Record<string, unknown> = {}) => ({
  id: "aa:model",
  label: "Some Model",
  aaScore: 40,
  backrestScore: 50,
  vramGb: 18,
  diskGb: 15,
  sizeKnown: true,
  feasible: true,
  installed: false,
  ...over,
});

const leg = (over: Record<string, unknown> = {}) => ({
  id: "cursor",
  label: "Cursor",
  connected: false,
  enabled: false,
  ...over,
});

const count = (html: string, text: string) => html.split(text).length - 1;

describe("Disable no AA score: an uninstalled model with no AA score is disabled while the toggle is on", () => {
  it("dims the row, names the reason in its state slot, and offers no install", () => {
    const html = localRowHtml(local({ aaScore: null }), { noScoreOff: true });
    expect(html).toContain("legDisabled");
    expect(html).toContain('<span class="tag bad">No AA score</span>');
    expect(html).not.toContain("data-install-local");
  });

  it("a model with an AA score stays installable", () => {
    const html = localRowHtml(local({ aaScore: 40 }), { noScoreOff: true });
    expect(html).not.toContain("legDisabled");
    expect(html).toContain("data-install-local");
  });

  it("an installed model is never disabled, even with no AA score, and keeps Uninstall", () => {
    const html = localRowHtml(local({ aaScore: null, installed: true }), { noScoreOff: true });
    expect(html).not.toContain("legDisabled");
    expect(html).toContain("data-uninstall-local");
  });

  it("with the toggle off, an unscored model is not dimmed and keeps Install", () => {
    const html = localRowHtml(local({ aaScore: null }));
    expect(html).not.toContain("legDisabled");
    expect(html).toContain("data-install-local");
  });

  it("the list shows one Install fewer per unscored model while the toggle is on", () => {
    const models = [local({ id: "aa:scored" }), local({ id: "aa:unscored", aaScore: null })];
    const on = legsListHtml({ localModels: models, noScoreOff: true });
    const off = legsListHtml({ localModels: models, noScoreOff: false });
    expect(count(on, "data-install-local=")).toBe(1);
    expect(count(off, "data-install-local=")).toBe(2);
    expect(count(on, "legDisabled")).toBe(1);
  });

  it("the sort row carries the toggle, pressed when it is on", () => {
    expect(localSortChipsHtml("aa", "desc", { noScoreOff: true })).toContain("data-no-score-off");
    expect(localSortChipsHtml("aa", "desc", { noScoreOff: true })).toMatch(
      /data-no-score-off[^>]*aria-pressed="true"/,
    );
    expect(localSortChipsHtml("aa", "desc", { noScoreOff: false })).toMatch(
      /data-no-score-off[^>]*aria-pressed="false"/,
    );
  });
});

describe("Collapse idle: the legs and local models that are neither connected nor installed leave the list", () => {
  const cursor = leg();
  const claude = leg({ id: "claude", label: "Claude Code", connected: true });
  const idle = local();
  const kept = local({ id: "aa:kept", label: "Kept", installed: true });

  it("an idle leg and an idle local model are not listed; a connected leg and an installed model are", () => {
    const html = legsListHtml({
      legs: [cursor, claude],
      localModels: [idle, kept],
      collapseIdle: true,
    });
    expect(html).not.toContain('data-leg="cursor"');
    expect(html).toContain('data-leg="claude"');
    expect(html).not.toContain('data-install-local="aa:model"');
    expect(html).toContain('data-uninstall-local="aa:kept"');
  });

  it("a line counts the folded rows and offers Show", () => {
    const html = legsListHtml({
      legs: [cursor, claude],
      localModels: [idle, kept],
      collapseIdle: true,
    });
    expect(html).toContain("1 idle leg and 1 local model collapsed");
    expect(html).toMatch(/data-idle-show[^>]*aria-pressed="false"/);
  });

  it("Show lists the folded rows again, and the line offers Collapse", () => {
    const html = legsListHtml({
      legs: [cursor, claude],
      localModels: [idle, kept],
      collapseIdle: true,
      showIdle: true,
    });
    expect(html).toContain('data-leg="cursor"');
    expect(html).toContain('data-install-local="aa:model"');
    expect(html).toContain("1 idle leg and 1 local model shown");
    expect(html).toMatch(/data-idle-show[^>]*aria-pressed="true"/);
  });

  it("with the toggle off, every row is listed and no line appears", () => {
    const html = legsListHtml({ legs: [cursor, claude], localModels: [idle, kept] });
    expect(html).toContain('data-leg="cursor"');
    expect(html).toContain('data-install-local="aa:model"');
    expect(html).not.toContain("data-idle-show");
    expect(html).toMatch(/data-collapse-idle[^>]*aria-pressed="false"/);
  });

  it("the Collapse idle chip stays at the top, pressed when on, above the line", () => {
    const html = legsListHtml({
      legs: [cursor, claude],
      localModels: [idle, kept],
      collapseIdle: true,
    });
    expect(html).toMatch(/data-collapse-idle[^>]*aria-pressed="true"/);
    expect(html.indexOf("data-collapse-idle")).toBeLessThan(html.indexOf("1 idle leg"));
  });

  it("no line appears when nothing is idle", () => {
    const html = legsListHtml({ legs: [claude], localModels: [kept], collapseIdle: true });
    expect(html).not.toContain("data-idle-show");
  });

  it("the local sort chips stay while every local model is folded away", () => {
    const html = legsListHtml({ legs: [claude], localModels: [idle], collapseIdle: true });
    expect(html).toContain('data-local-sort="aa"');
    expect(html).not.toContain("data-install-local");
  });

  it("a folded leg does not make the list say No legs", () => {
    const html = legsListHtml({ legs: [cursor], localModels: [], collapseIdle: true });
    expect(html).not.toContain("No legs");
    expect(html).toContain("1 idle leg collapsed");
  });
});
