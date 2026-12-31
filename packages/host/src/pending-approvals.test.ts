import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPROVAL_MAX, APPROVAL_TTL_MS, createPendingApprovals } from "./pending-approvals.js";

describe("phones waiting for the PC's decision", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("holds a request, lists it, and settles it once when the PC allows it", () => {
    const approvals = createPendingApprovals();
    const outcomes: string[] = [];
    const request = approvals.add("Android 17 · CPH2655", (o) => outcomes.push(o));
    expect(request).not.toBeNull();
    expect(approvals.list()).toEqual([
      expect.objectContaining({ id: request?.id, label: "Android 17 · CPH2655" }),
    ]);
    expect(approvals.decide(request?.id ?? "", true)).toBe(true);
    expect(outcomes).toEqual(["allow"]);
    expect(approvals.list()).toEqual([]);
    expect(approvals.decide(request?.id ?? "", true)).toBe(false);
  });

  it("settles a denied request as deny", () => {
    const approvals = createPendingApprovals();
    const outcomes: string[] = [];
    const request = approvals.add("Phone", (o) => outcomes.push(o));
    approvals.decide(request?.id ?? "", false);
    expect(outcomes).toEqual(["deny"]);
  });

  it("times out a request nobody decides after the approval window", () => {
    const approvals = createPendingApprovals();
    const outcomes: string[] = [];
    approvals.add("Phone", (o) => outcomes.push(o));
    vi.advanceTimersByTime(APPROVAL_TTL_MS - 1);
    expect(outcomes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(outcomes).toEqual(["timeout"]);
    expect(approvals.list()).toEqual([]);
  });

  it("refuses a new request once the list is full", () => {
    const approvals = createPendingApprovals();
    for (let i = 0; i < APPROVAL_MAX; i += 1) approvals.add(`Phone ${i}`, () => undefined);
    expect(approvals.add("one more", () => undefined)).toBeNull();
  });

  it("drops a request without deciding it, for example when its socket closed", () => {
    const approvals = createPendingApprovals();
    const outcomes: string[] = [];
    const request = approvals.add("Phone", (o) => outcomes.push(o));
    expect(approvals.drop(request?.id ?? "")).toBe(true);
    vi.advanceTimersByTime(APPROVAL_TTL_MS);
    expect(outcomes).toEqual([]);
  });

  it("does not decide an unknown id", () => {
    const approvals = createPendingApprovals();
    expect(approvals.decide("nope", true)).toBe(false);
  });
});
