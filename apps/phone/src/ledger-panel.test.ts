import { describe, expect, it } from "vitest";
import { ledgerPanelHtml } from "../www/ledger-panel.js";

describe("ledger-panel (S87-06)", () => {
  it("renders empty state when there are no ledger rows", () => {
    const html = ledgerPanelHtml({
      rows: [],
      audit: { orphanRoutines: [], rowsWithoutRoutine: [], claimedButUnset: [] },
    });
    expect(html).toContain("No delegated ledger rows yet");
    expect(html).toContain("Orphan routines: 0");
  });

  it("renders keep, pause, and delete controls per row plus audit counts", () => {
    const html = ledgerPanelHtml({
      rows: [
        {
          id: "ldg_1",
          assigneeBotId: "bot_scout",
          brief: "Daily CI check",
          trigger: "0 7 * * *",
          status: "proposed",
        },
      ],
      audit: {
        orphanRoutines: [{ id: "rt_x" }],
        rowsWithoutRoutine: [{ id: "ldg_1" }],
        claimedButUnset: [{ ledgerId: "ldg_1", fields: ["check"] }],
      },
    });
    expect(html).toContain("bot_scout");
    expect(html).toContain("Daily CI check");
    expect(html).toContain('data-ledger-act="keep"');
    expect(html).toContain('data-ledger-act="pause"');
    expect(html).toContain('data-ledger-act="delete"');
    expect(html).toContain("Orphan routines: 1");
    expect(html).toContain("Missing routine: 1");
    expect(html).toContain("Claimed-but-unset: 1");
  });
});
