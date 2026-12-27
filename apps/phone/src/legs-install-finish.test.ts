import { describe, expect, it } from "vitest";
import { installFinishedView } from "../www/legs-list-model.js";

// The install window stays open until the owner closes it, so it has to say how the pull ended, drop Cancel, and stop
// its timer when the host answers. Found on 2026-12-26: a Cancel pressed after a pull had already finished stuck at
// "Cancelling…" and the window kept reading "Installing".
describe("the install window after the host reports the pull finished", () => {
  it("a pull that succeeded reads Installed, fills the bar, and drops Cancel", () => {
    const v = installFinishedView({ ok: true, message: "hf.co/x:Q4 installed." });
    expect(v.headline).toBe("Installed");
    expect(v.barPct).toBe(100);
    expect(v.cancelShown).toBe(false);
    expect(v.stopTimer).toBe(true);
    expect(v.status).toBe("hf.co/x:Q4 installed.");
  });

  it("a pull the owner cancelled reads Install cancelled and leaves the bar where it stopped", () => {
    const v = installFinishedView({ ok: false, message: "hf.co/x:Q4 install cancelled." });
    expect(v.headline).toBe("Install cancelled");
    expect(v.barPct).toBeNull();
    expect(v.cancelShown).toBe(false);
    expect(v.stopTimer).toBe(true);
  });

  it("a Cancel pressed after the pull had already ended reads Install finished, not Cancelling", () => {
    const v = installFinishedView({ ok: false, message: "No install is running for that model." });
    expect(v.headline).toBe("Install finished");
    expect(v.cancelShown).toBe(false);
  });

  it("any other failure reads Install failed and keeps the host's reason", () => {
    const v = installFinishedView({ ok: false, message: "Exited with code 1" });
    expect(v.headline).toBe("Install failed");
    expect(v.status).toBe("Exited with code 1");
    expect(v.barPct).toBeNull();
  });

  it("a finish message with no text still gives the window a status", () => {
    expect(installFinishedView({ ok: true }).status).toBe("Installed.");
    expect(installFinishedView({ ok: false }).status).toBe("Install failed.");
  });
});
