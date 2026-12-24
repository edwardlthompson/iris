import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { irisHome } from "./iris-home.js";
import { jsonObject, readStateFile } from "./state-file.js";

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
  file: string = join(irisHome(), "cli-sessions.json"),
): CliSessionStore {
  // Rule R-02: set() writes this map back, so an unreadable map is kept aside, never read as empty.
  const read = (): Shape => readStateFile(file, {} as Shape, (text) => jsonObject<Shape>(text));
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
