// Pure rules for the image models sheet: what each model row says and which one button it offers. The DOM lives in images-tab.js.

/** The prompt a model test sends: short, Safe, and easy to judge by eye. */
export const TEST_PROMPT = "a lighthouse on a rocky coast at dawn, oil painting";

/** Gigabytes to two decimals, worded the same way as the host. */
export function gigabytesText(bytes) {
  return `${(Number(bytes) / 1024 ** 3).toFixed(2)} GB`;
}

/** A download as a whole percent from 0 to 100. */
export function downloadPercent(progress) {
  if (!progress || !progress.total) return 0;
  return Math.min(100, Math.floor((progress.done / progress.total) * 100));
}

/** The line under the sheet title, about the folder ComfyUI reads its checkpoints from. */
export function folderText(folder) {
  return folder
    ? `Models folder: ${folder}`
    : "No models folder set. Give the folder ComfyUI reads its checkpoints from, such as D:\\ComfyUI\\models\\checkpoints.";
}

/** One line about the local engines that answered, or why none did. */
export function engineStatusText(engines) {
  const list = Array.isArray(engines) ? engines : [];
  if (list.length === 0) {
    return "No local image engine answers. Start ComfyUI on this computer, then open this sheet again.";
  }
  return list
    .map((e) => {
      const n = Array.isArray(e.models) ? e.models.length : 0;
      return `${e.id}: ${e.health} · ${n} checkpoint${n === 1 ? "" : "s"} visible`;
    })
    .join("; ");
}

/**
 * What one catalogue row says, and the one button it offers. `row` is a host model row with `seenByEngine`, `active` is
 * the download running now (or null), and `engines` is the local engines the host reported.
 */
export function modelRowView(row, active, engines) {
  const elo = row.aaElo ? ` · AA Elo ${row.aaElo}` : "";
  const rankBadge =
    row.rank && row.score
      ? `#${row.rank}${elo} · Score ${row.score}`
      : row.score
        ? `Score ${row.score}${elo}`
        : "";
  const disabled = row.disabled === true;
  const presetText = row.preset
    ? `Default: ${row.preset.steps} steps · CFG ${row.preset.cfg}`
    : "";
  const base = {
    id: row.id,
    presetText,
    label: row.label,
    rankBadge,
    censored: row.censored === true,
    censorLabel: row.censored === true ? "Censored" : "Uncensored",
    notes: row.notes || "",
    artStyle: row.artStyle || "",
    sampleImage: row.sampleImage || "",
    compatReason: row.compatReason || "",
    disabled,
    canToggle: row.state === "installed",
    canDelete: row.state === "installed" || row.state === "partial" || row.state === "conflict",
    progress: null,
    engineId: null,
    reason: null,
  };
  if (active && active.id === row.id) {
    const progress = downloadPercent(active);
    return {
      ...base,
      progress,
      detail: `Downloading ${progress}% · ${gigabytesText(active.done)} of ${gigabytesText(active.total)}`,
      action: "stop",
      actionLabel: "Stop",
      enabled: true,
    };
  }
  if (row.state === "installed") {
    const engine = (Array.isArray(engines) ? engines : []).find(
      (e) => e.health !== "down" && Array.isArray(e.models) && e.models.includes(row.fileName),
    );
    if (row.seenByEngine && engine) {
      return {
        ...base,
        engineId: engine.id,
        detail: disabled
          ? `Deactivated · ${gigabytesText(row.bytes)} · skipped by auto-routing`
          : `Installed · ${gigabytesText(row.bytes)} · ready in ${engine.id}`,
        action: "test",
        actionLabel: "Test image",
        enabled: true,
      };
    }
    return {
      ...base,
      detail:
        "Installed, but ComfyUI does not list it yet. Restart ComfyUI, then open this sheet again.",
      action: "none",
      actionLabel: "",
      enabled: false,
    };
  }
  if (row.state === "conflict") {
    return {
      ...base,
      detail: row.reason || "A different file has this name.",
      reason: row.reason || null,
      action: "none",
      actionLabel: "",
      enabled: false,
    };
  }
  const partial = row.state === "partial";
  const detail = partial
    ? `Partly downloaded: ${gigabytesText(row.haveBytes)} of ${gigabytesText(row.bytes)} · ${row.license}`
    : `Not installed · ${gigabytesText(row.bytes)} · ${row.license}`;
  const reason = active
    ? `${active.id} is downloading. Wait for it to finish, or stop it.`
    : row.canInstall
      ? null
      : row.reason || null;
  return {
    ...base,
    detail,
    reason,
    action: "install",
    actionLabel: partial ? "Resume" : "Install",
    enabled: Boolean(row.canInstall) && !active,
  };
}
