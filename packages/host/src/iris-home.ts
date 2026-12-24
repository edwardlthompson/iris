import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The Iris state folder: IRIS_HOME when it is set (tests, portable installs), otherwise ~/.iris.
 * Every ~/.iris path in the host goes through here (rule R-05 in docs/IRIS_RULES.md), so a test run that sets
 * IRIS_HOME never reads or writes the owner's real files.
 */
export function irisHome(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}
