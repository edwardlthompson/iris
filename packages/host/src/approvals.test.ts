import { describe, expect, it } from "vitest";
import {
  approvalPending,
  denyAllPending,
  requestPhoneApproval,
  requestTimedPhoneApproval,
  settleApproval,
} from "./approvals.js";

describe("phone approvals", () => {
  it("resumes with the answer the phone sends", async () => {
    const sent: string[][] = [];
    const answer = requestPhoneApproval("a1", (labels) => sent.push(labels));
    expect(sent).toEqual([["Allow", "Deny"]]);
    expect(approvalPending("a1")).toBe(true);
    expect(settleApproval("a1", "Allow")).toBe(true);
    await expect(answer).resolves.toBe("Allow");
    expect(approvalPending("a1")).toBe(false);
  });

  it("answers Deny when no reply comes in time, and forgets the approval", async () => {
    const answer = requestTimedPhoneApproval("a2", () => {}, 20);
    await expect(answer).resolves.toBe("Deny");
    expect(approvalPending("a2")).toBe(false);
    expect(settleApproval("a2", "Allow")).toBe(false);
  });

  it("does not time out when the phone answers first", async () => {
    const answer = requestTimedPhoneApproval("a3", () => {}, 50);
    settleApproval("a3", "Allow");
    await expect(answer).resolves.toBe("Allow");
  });

  it("denies every open approval when Stop clears the board", async () => {
    const a = requestPhoneApproval("stop-a", () => {});
    const b = requestPhoneApproval("stop-b", () => {});
    expect(denyAllPending("Deny")).toBe(2);
    await expect(a).resolves.toBe("Deny");
    await expect(b).resolves.toBe("Deny");
    expect(approvalPending("stop-a")).toBe(false);
  });
});
