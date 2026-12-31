import { describe, expect, it } from "vitest";
import {
  commandGuardReason,
  deleteFileGuardReason,
  gitBulkAddScratchReason,
  writeFileGuardReason,
} from "./pool-guard-commands.js";

const tracked = new Set([
  "desktopapp.kt",
  "desktopepisodesourcetest.kt",
  "build.gradle.kts",
  "readme.md",
]);

describe("commandGuardReason: tracked files", () => {
  it("refuses Remove-Item on a tracked test file (the 10Hb deletion)", () => {
    expect(
      commandGuardReason('Remove-Item -Force "C:\\repo\\DesktopEpisodeSourceTest.kt"', tracked),
    ).toMatch(/existing file/);
  });

  it("refuses del on a tracked file", () => {
    expect(commandGuardReason("del DesktopApp.kt", tracked)).toMatch(/existing file/);
  });

  it("refuses the move-to-.bak-then-delete pattern", () => {
    expect(
      commandGuardReason(
        "move DesktopEpisodeSourceTest.kt DesktopEpisodeSourceTest.kt.bak",
        tracked,
      ),
    ).toMatch(/existing file/);
  });

  it("refuses Set-Content, Out-File and Copy-Item that name a tracked file", () => {
    expect(
      commandGuardReason('Set-Content -Path DesktopApp.kt -Value "x"', tracked),
    ).not.toBeNull();
    expect(commandGuardReason("Out-File -FilePath DesktopApp.kt", tracked)).not.toBeNull();
    expect(commandGuardReason("Copy-Item new.kt DesktopApp.kt -Force", tracked)).not.toBeNull();
  });

  it("refuses a redirect that overwrites a tracked file", () => {
    expect(commandGuardReason("echo x > DesktopApp.kt", tracked)).not.toBeNull();
  });

  it("refuses a script that writes a tracked file through an API", () => {
    expect(
      commandGuardReason("node -e \"require('fs').writeFileSync('DesktopApp.kt','x')\"", tracked),
    ).not.toBeNull();
  });

  it("allows reading a tracked file", () => {
    expect(commandGuardReason("type DesktopApp.kt", tracked)).toBeNull();
    expect(
      commandGuardReason("Get-Content DesktopApp.kt | Select-String remember", tracked),
    ).toBeNull();
  });

  it("allows deleting an untracked scratch file", () => {
    expect(
      commandGuardReason("if exist iris-desktop.txt del iris-desktop.txt", tracked),
    ).toBeNull();
  });

  it("allows sending build output into a new file", () => {
    expect(
      commandGuardReason(
        ".\\gradlew.bat --offline :composeApp:test > iris-desktop.txt 2>&1",
        tracked,
      ),
    ).toBeNull();
  });
});

describe("commandGuardReason: recursive deletes, git and Iris processes", () => {
  it("refuses recursive deletes of any folder", () => {
    expect(
      commandGuardReason(
        "Remove-Item -Recurse -Force examples\\desktop\\compose\\composeApp\\src",
        tracked,
      ),
    ).toMatch(/recursive/i);
    expect(commandGuardReason("rm -rf build", tracked)).toMatch(/recursive/i);
    expect(commandGuardReason("rmdir /s /q build", tracked)).toMatch(/recursive/i);
  });

  it("refuses git commands that rewrite the work tree or the history", () => {
    for (const c of [
      "git reset --hard",
      "git checkout -- DesktopApp.kt",
      "git restore .",
      "git clean -fd",
      "git stash",
      "git commit -m wip",
      "git push origin main",
    ]) {
      expect(commandGuardReason(c, tracked), c).toMatch(/git/);
    }
  });

  it("allows read-only git", () => {
    for (const c of [
      "git status --short",
      "git diff --stat",
      "git log -1 --oneline",
      "git ls-files",
    ]) {
      expect(commandGuardReason(c, tracked), c).toBeNull();
    }
  });

  it("allows add/commit/tag/push when allowGitWrite is true, while still blocking destructive git", () => {
    expect(commandGuardReason("git add -A", tracked, { allowGitWrite: true })).toBeNull();
    expect(
      commandGuardReason('git commit -m "chore: release"', tracked, { allowGitWrite: true }),
    ).toBeNull();
    expect(
      commandGuardReason("git tag -a v1.0.0 -m v1", tracked, { allowGitWrite: true }),
    ).toBeNull();
    expect(commandGuardReason("git push origin main", tracked, { allowGitWrite: true })).toBeNull();
    expect(
      commandGuardReason("git push --force origin main", tracked, { allowGitWrite: true }),
    ).toMatch(/destructive/);
    expect(commandGuardReason("git reset --hard", tracked, { allowGitWrite: true })).toMatch(
      /destructive/,
    );
    expect(commandGuardReason("git clean -fd", tracked, { allowGitWrite: true })).toMatch(
      /destructive/,
    );
    expect(commandGuardReason("git branch -D foo", tracked, { allowGitWrite: true })).toMatch(
      /destructive/,
    );
  });

  it("allows git merge when the request asks for a git write, and still refuses it otherwise", () => {
    expect(
      commandGuardReason("git merge --no-ff origin/main", tracked, { allowGitWrite: true }),
    ).toBeNull();
    expect(commandGuardReason("git merge --abort", tracked, { allowGitWrite: true })).toBeNull();
    expect(commandGuardReason("git merge origin/main", tracked)).toMatch(/change the work tree/);
    expect(commandGuardReason("git pull origin main", tracked, { allowGitWrite: true })).toMatch(
      /destructive/,
    );
  });

  it("blocks bulk git add -A / . when untracked scratch/agent artifacts exist (T31)", () => {
    const junk = [
      "$null",
      ".iris/guardrails.md",
      "hub-step.err",
      "examples/android/test_out.txt",
      "src/app.ts",
    ];
    const whyA = gitBulkAddScratchReason("git add -A", junk);
    expect(whyA).toMatch(/\$null/);
    expect(whyA).toMatch(/\.iris\/guardrails\.md/);
    expect(gitBulkAddScratchReason("git add .", junk)).toMatch(/hub-step\.err/);
    expect(gitBulkAddScratchReason("git add src/app.ts", junk)).toBeNull();
    expect(gitBulkAddScratchReason("git add -A", ["src/app.ts", "README.md"])).toBeNull();
  });

  it("refuses stopping Iris processes", () => {
    expect(commandGuardReason("taskkill /F /IM iris-desktop.exe", tracked)).toMatch(/Iris/);
    expect(commandGuardReason("Stop-Process -Name iris", tracked)).toMatch(/Iris/);
  });

  it("refuses adb uninstall, pm clear, and DROP TABLE to prevent wiping user data", () => {
    expect(
      commandGuardReason("adb -s TABLET_SERIAL uninstall org.aetherfeed.app", tracked),
    ).toMatch(/destroys user data/i);
    expect(commandGuardReason("adb shell pm clear org.aetherfeed.app", tracked)).toMatch(
      /destroys user data/i,
    );
    expect(commandGuardReason("sqlite3 db.sqlite 'DROP TABLE articles;'", tracked)).toMatch(
      /destroys user data/i,
    );
    expect(
      commandGuardReason("adb -s TABLET_SERIAL install -r app-release.apk", tracked),
    ).toBeNull();
  });
});

describe("writeFileGuardReason and deleteFileGuardReason", () => {
  it("refuses write_file over a file that existed before this run", () => {
    expect(
      writeFileGuardReason("DesktopApp.kt", { existedBefore: true, mode: "overwrite" }),
    ).toMatch(/edit_file/);
  });

  it("allows write_file for a new file, and append to any file", () => {
    expect(
      writeFileGuardReason("NewTest.kt", { existedBefore: false, mode: "overwrite" }),
    ).toBeNull();
    expect(writeFileGuardReason("notes.log", { existedBefore: true, mode: "append" })).toBeNull();
  });

  it("refuses delete_file unless this run created the file", () => {
    expect(deleteFileGuardReason("DesktopApp.kt", { createdThisRun: false })).toMatch(/owner/);
    expect(deleteFileGuardReason("scratch.txt", { createdThisRun: true })).toBeNull();
  });
});
