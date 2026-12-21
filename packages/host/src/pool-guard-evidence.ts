/**
 * Evidence checks for a worker run. Pure: the runtime keeps a ledger of tool outcomes and passes it here with the
 * final report, so each claim is checked against what the tools printed. Checks return violations; the runtime
 * decides whether to nudge the model once or to add a visible guardian note.
 */

export type GuardEntry = {
  seq: number;
  kind: "write" | "delete" | "command";
  name: string;
  path?: string;
  command?: string;
  ok: boolean;
  output: string;
};

export type Summary = "pass" | "fail" | "none";
export type Violation = { code: string; severity: "block" | "warn"; message: string };

const VERIFIER =
  /gradlew(?:\.bat)?\b|\bgradle\b|\bvitest\b|\btsc\b|\beslint\b|\bruff\b|\bpytest\b|\bjest\b|\b(?:npm|pnpm|yarn)\s+(?:run\s+)?(?:test|build|lint|typecheck|check)\b|\bgo\s+(?:test|build|vet)\b|\bcargo\s+(?:test|build|check|clippy)\b|\bdotnet\s+(?:test|build)\b|\bmake\s+(?:test|check|build)\b/i;
const FAIL_WORDS = /BUILD FAILED|FAILURE:|npm ERR!|\bFAILED\b/;
const FAIL_COUNT = /\b[1-9]\d*\s+failed\b|\bfailures?:\s*[1-9]/i;
const PASS_WORDS = /BUILD SUCCESSFUL|\b\d+\s+passed\b/i;
const SUCCESS_CLAIM =
  /\b(?:all (?:tests? )?(?:green|passing|pass)|tests? pass(?:ed|es|ing)?|tests? green|BUILD SUCCESSFUL|build (?:is )?green|everything (?:passes|works)|no failures)\b/i;
const COUNT_CLAIM = /\b(\d[\d,]*)\s+(?:tests?|specs?|passing|passed|examples?)\b/gi;
const FILE_CLAIM =
  /\b[\w.-]+\.(?:kt|kts|ts|tsx|js|mjs|cjs|json|md|xml|gradle|py|java|go|rs|yml|yaml|toml|html|css|swift)\b/gi;
const CHANGE_VERB =
  /\b(?:changed|edited|modified|wrote|updated|created|added|deleted|removed|rewrote|fixed|renamed)\b/i;
const HYPOTHETICAL_OR_NEGATED =
  /\b(?:if you want|needs? to be|should be|would be|could be|haven't|have not|hasn't|has not|didn't|did not|not yet|won't|will not|to fix|before i|want me to|left untouched|remain untouched)\b/i;

export function isVerifierCommand(command: string): boolean {
  return VERIFIER.test(command);
}

/** Reads the summary lines of Gradle, vitest, jest and pytest output. */
export function summaryOf(output: string): Summary {
  if (FAIL_WORDS.test(output) || FAIL_COUNT.test(output)) return "fail";
  return PASS_WORDS.test(output) ? "pass" : "none";
}

/** A non-zero exit always fails. A clean exit with no summary line (tsc --noEmit, for example) counts as a pass. */
function verdictOf(entry: GuardEntry): Summary {
  if (!entry.ok) return "fail";
  const s = summaryOf(entry.output);
  return s === "none" ? "pass" : s;
}

function lastVerifier(ledger: readonly GuardEntry[]): GuardEntry | undefined {
  const runs = ledger.filter((e) => e.kind === "command" && isVerifierCommand(e.command ?? ""));
  return runs[runs.length - 1];
}

export function verificationState(ledger: readonly GuardEntry[]): {
  latest: Summary;
  verifiedAfterLastChange: boolean;
} {
  const last = lastVerifier(ledger);
  const latest: Summary = last ? verdictOf(last) : "none";
  let lastChange = 0;
  for (const e of ledger)
    if (e.kind !== "command" && e.ok && e.seq > lastChange) lastChange = e.seq;
  return {
    latest,
    verifiedAfterLastChange: latest === "pass" && last !== undefined && last.seq > lastChange,
  };
}

function successViolations(ledger: readonly GuardEntry[]): Violation[] {
  const state = verificationState(ledger);
  if (state.latest === "fail") {
    return [
      {
        code: "success-contradicted",
        severity: "block",
        message: "The report claims success, but the last test or build run failed.",
      },
    ];
  }
  if (!state.verifiedAfterLastChange) {
    return [
      {
        code: "success-without-verification",
        severity: "block",
        message:
          "The report claims success, but no passing build or test ran after the last change.",
      },
    ];
  }
  return [];
}

function countViolations(text: string, ledger: readonly GuardEntry[]): Violation[] {
  const printed = ledger
    .filter((e) => e.kind === "command")
    .map((e) => e.output)
    .join("\n");
  const missing = new Set<string>();
  for (const m of text.matchAll(COUNT_CLAIM)) {
    const n = (m[1] ?? "").replace(/,/g, "");
    if (n && !new RegExp(`(?:^|\\D)${n}(?!\\d)`).test(printed)) missing.add(n);
  }
  if (missing.size === 0) return [];
  return [
    {
      code: "count-not-in-output",
      severity: "warn",
      message: `The report gives counts that no run printed: ${[...missing].join(", ")}.`,
    },
  ];
}

const baseName = (p: string): string => (p.split(/[\\/]/).pop() ?? p).toLowerCase();

function fileViolations(text: string, ledger: readonly GuardEntry[]): Violation[] {
  const touched = new Set<string>();
  for (const e of ledger) if (e.kind !== "command" && e.ok && e.path) touched.add(baseName(e.path));
  const missing = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
    if (!CHANGE_VERB.test(sentence)) continue;
    if (HYPOTHETICAL_OR_NEGATED.test(sentence)) continue;
    for (const m of sentence.matchAll(FILE_CLAIM))
      if (!touched.has(baseName(m[0]))) missing.add(m[0]);
  }
  if (missing.size === 0) return [];
  return [
    {
      code: "file-not-changed",
      severity: "warn",
      message: `The report says these files changed, but no successful edit or write touched them: ${[...missing].join(", ")}.`,
    },
  ];
}

/** Checks the final report against the ledger. Blocks mean the report must be corrected; warnings are shown to the owner. */
export function checkClaims(finalText: string, ledger: readonly GuardEntry[]): Violation[] {
  return [
    ...(SUCCESS_CLAIM.test(finalText) ? successViolations(ledger) : []),
    ...countViolations(finalText, ledger),
    ...fileViolations(finalText, ledger),
  ];
}
