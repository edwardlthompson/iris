import { describe, expect, it } from "vitest";
import { parseGitHubRemote } from "./github-remote.js";

describe("parseGitHubRemote", () => {
  it("reads owner and name from an https remote, with or without .git or a trailing slash", () => {
    expect(parseGitHubRemote("https://github.com/acme/widget.git")).toEqual({
      owner: "acme",
      name: "widget",
    });
    expect(parseGitHubRemote("https://github.com/acme/widget")).toEqual({
      owner: "acme",
      name: "widget",
    });
    expect(parseGitHubRemote("https://github.com/acme/widget/")).toEqual({
      owner: "acme",
      name: "widget",
    });
  });

  it("reads the scp-style and ssh forms", () => {
    expect(parseGitHubRemote("git@github.com:acme/widget.git")).toEqual({
      owner: "acme",
      name: "widget",
    });
    expect(parseGitHubRemote("ssh://git@github.com/acme/widget.git")).toEqual({
      owner: "acme",
      name: "widget",
    });
  });

  it("returns null for another host, a missing name, a dot name, or credentials in the URL", () => {
    expect(parseGitHubRemote("https://gitlab.com/acme/widget.git")).toBeNull();
    expect(parseGitHubRemote("https://github.com/acme")).toBeNull();
    expect(parseGitHubRemote("https://github.com/acme/.")).toBeNull();
    expect(parseGitHubRemote("https://token@github.com/acme/widget.git")).toBeNull();
    expect(parseGitHubRemote("https://github.com.evil.example/acme/widget")).toBeNull();
  });

  it("keeps the case the remote uses", () => {
    expect(parseGitHubRemote("https://github.com/Acme/Widget.git")).toEqual({
      owner: "Acme",
      name: "Widget",
    });
  });
});
