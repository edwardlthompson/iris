// Pure view-model for llama.cpp leg health states in the UI (S92-08 / brief S91-08).
// Failed and unavailable states are dimmed, never hidden.

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export const LLAMACPP_HEALTH_STATES = Object.freeze([
  "ready",
  "loading",
  "stopped",
  "no_binary",
  "low_vram",
  "model_missing",
  "failed",
]);

const DEFAULT_META = Object.freeze({
  ready: {
    label: "Ready",
    reason: "Loaded and answering locally at $0.",
    action: "stop",
    actionLabel: "Stop",
    dimmed: false,
  },
  loading: {
    label: "Loading",
    reason: "Starting llama-server and loading weights into VRAM…",
    action: "stop",
    actionLabel: "Cancel",
    dimmed: false,
  },
  stopped: {
    label: "Stopped",
    reason: "Not running right now.",
    action: "start",
    actionLabel: "Start",
    dimmed: false,
  },
  no_binary: {
    label: "No binary",
    reason: "llama-server binary not found on this PC.",
    action: "install_binary",
    actionLabel: "Install guide",
    dimmed: true,
  },
  low_vram: {
    label: "Not enough VRAM",
    reason: "ComfyUI is holding VRAM (20 GB free needed).",
    action: "stop_comfyui",
    actionLabel: "Stop ComfyUI",
    dimmed: true,
  },
  model_missing: {
    label: "Model missing",
    reason: "Muse Glimmer 1.5 30B is not downloaded yet.",
    action: "download_model",
    actionLabel: "Download",
    dimmed: true,
  },
  failed: {
    label: "Failed",
    reason: "llama-server failed to start. Check the log and retry.",
    action: "retry",
    actionLabel: "Retry",
    dimmed: true,
  },
});

/** Resolves a normalized health view descriptor; unknown states fall back to `failed` (dimmed, never hidden). */
export function llamacppHealthView(input = {}) {
  const key = LLAMACPP_HEALTH_STATES.includes(input?.state) ? input.state : "failed";
  const base = DEFAULT_META[key];
  return {
    state: key,
    label: base.label,
    reason: input?.reason ? String(input.reason) : base.reason,
    action: input?.action ? String(input.action) : base.action,
    actionLabel: input?.actionLabel ? String(input.actionLabel) : base.actionLabel,
    dimmed: base.dimmed,
    hidden: false,
  };
}

/** Renders the llama.cpp health row; failed/unavailable rows remain visible and dimmed. */
export function llamacppHealthRowHtml(input = {}) {
  const v = llamacppHealthView(input);
  const style = v.dimmed ? ' style="opacity:.6"' : "";
  const dotCls = v.state === "ready" ? "ok" : v.state === "loading" ? "warn" : "bad";
  return (
    `<div class="optRow legRow llamacppHealth${v.dimmed ? " is-dimmed" : ""}" data-llamacpp-state="${esc(v.state)}"${style}>` +
    `<div class="legPick"><span class="dot ${dotCls}"></span>` +
    `<span class="lbl">llama.cpp (local) · ${esc(v.label)}<span class="sub">${esc(v.reason)}</span></span></div>` +
    `<button type="button" class="legAct" data-llamacpp-action="${esc(v.action)}">${esc(v.actionLabel)}</button>` +
    `</div>`
  );
}
