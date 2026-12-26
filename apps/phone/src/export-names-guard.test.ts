import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const www = resolve(here, "../www");
const jsFiles = readdirSync(www).filter((f) => f.endsWith(".js"));
const source = (file: string) => readFileSync(resolve(www, file), "utf8");

describe("every export in the phone UI gets the same name format", () => {
  it("scans the phone UI's JavaScript", () => {
    expect(jsFiles.length).toBeGreaterThan(20);
  });

  it("never sets a fixed download name in markup, so links are named at click time", () => {
    const offenders = jsFiles.filter((f) => /\sdownload="/.test(source(f)));
    expect(offenders).toEqual([]);
  });

  it("names every assigned download through exportFileName", () => {
    const offenders = jsFiles.filter(
      (f) =>
        /\.download\s*=/.test(source(f)) &&
        !/from\s+["']\.\/export-file-name\.js["']/.test(source(f)),
    );
    expect(offenders).toEqual([]);
  });

  it("installs the click-time naming once, at startup", () => {
    expect(source("boot.js")).toMatch(/installExportNames\(document\)/);
  });
});
