import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Which ACP session each chat uses on each command-line leg, so a later prompt resumes it with
 * session/load. The file is small and read on each use, so a restart keeps every chat.
 */
export type CliSessionStore = {
  get(leg: string, chatKey: string): string | null;
  set(leg: string, chatKey: string, sessionId: string): void;
  forget(leg: string, chatKey: string): void;
  /** Whether the leg's agent advertised session/fork the last time it started. Null until a turn has run. */
  canFork(leg: string): boolean | null;
  setCanFork(leg: string, value: boolean): void;
};

type Shape = Record<string, string>;

const forkKey = (leg: string): string => `${leg}|#canFork`;

const keyOf = (leg: string, chatKey: string): string => `${leg}|${chatKey}`;

export function createCliSessionStore(
  file: string = join(homedir(), ".iris", "cli-sessions.json"),
): CliSessionStore {
  const read = (): Shape => {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
      return parsed && typeof parsed === "object" ? (parsed as Shape) : {};
    } catch {
      return {};
    }
  };
  const write = (data: Shape): void => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(data), "utf8");
    } catch {
      /* best effort: the next prompt starts a new session instead */
    }
  };
  return {
    get: (leg, chatKey) => read()[keyOf(leg, chatKey)] ?? null,
    set: (leg, chatKey, sessionId) => {
      const data = read();
      data[keyOf(leg, chatKey)] = sessionId;
      write(data);
    },
    canFork: (leg) => {
      const v = read()[forkKey(leg)];
      return v === "1" ? true : v === "0" ? false : null;
    },
    setCanFork: (leg, value) => {
      const data = read();
      data[forkKey(leg)] = value ? "1" : "0";
      write(data);
    },
    forget: (leg, chatKey) => {
      const data = read();
      delete data[keyOf(leg, chatKey)];
      write(data);
    },
  };
}
