/**
 * The rules for one device_action request. The host's device bridge and the MCP server that the Claude
 * route runs both use them, so a request that breaks a rule is refused before anything reaches a device.
 */

export const DEVICE_ACTIONS = [
  "clipboard_read",
  "open_url",
  "notify",
  "focus_window",
  "active_window",
  "node_capabilities",
  "ui_click",
  "ui_fill",
  "ui_extract",
  "ui_snapshot",
] as const;

export type DeviceAction = (typeof DEVICE_ACTIONS)[number];

export const DEVICE_TARGETS = ["android", "desktop", "any"] as const;

export type DeviceTarget = (typeof DEVICE_TARGETS)[number];

export type DeviceInput = {
  action: DeviceAction;
  target?: DeviceTarget;
  selector?: string;
  text?: string;
  url?: string;
};

export type DeviceParse = { ok: true; input: DeviceInput } | { ok: false; error: string };

export const MAX_TEXT = 4_000;
export const MAX_SELECTOR = 300;
export const MAX_URL = 2_000;

/** Actions that cannot run without a selector. */
const NEEDS_SELECTOR: ReadonlySet<DeviceAction> = new Set<DeviceAction>(["ui_click", "ui_fill"]);

type Raw = {
  action?: unknown;
  target?: unknown;
  selector?: unknown;
  text?: unknown;
  url?: unknown;
};

function refuse(why: string): DeviceParse {
  return { ok: false, error: `Refused: ${why}` };
}

function isAction(value: unknown): value is DeviceAction {
  return typeof value === "string" && (DEVICE_ACTIONS as readonly string[]).includes(value);
}

function isTarget(value: unknown): value is DeviceTarget {
  return typeof value === "string" && (DEVICE_TARGETS as readonly string[]).includes(value);
}

/** Checks one device_action request. Returns the clean input, or a refusal the caller can show. */
export function parseDeviceRequest(raw: unknown): DeviceParse {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return refuse("the request must be an object.");
  }
  const r = raw as Raw;
  if (!isAction(r.action)) {
    return refuse(`action must be one of ${DEVICE_ACTIONS.join(", ")}.`);
  }
  const action: DeviceAction = r.action;
  const input: DeviceInput = { action };

  if (r.target !== undefined) {
    if (!isTarget(r.target)) return refuse("target must be android, desktop or any.");
    input.target = r.target;
  }
  if (r.selector !== undefined) {
    if (typeof r.selector !== "string") return refuse("selector must be text.");
    if (r.selector.length > MAX_SELECTOR) return refuse("the selector is too long.");
    input.selector = r.selector;
  }
  if (NEEDS_SELECTOR.has(action) && !input.selector?.trim()) {
    return refuse(`${action} needs a selector.`);
  }
  if (r.text !== undefined) {
    if (typeof r.text !== "string") return refuse("text must be text.");
    if (r.text.length > MAX_TEXT) return refuse("the text is too long.");
    input.text = r.text;
  }
  if (action === "ui_fill" && input.text === undefined) {
    return refuse("ui_fill needs text.");
  }
  if (r.url !== undefined) {
    if (typeof r.url !== "string" || r.url.length > MAX_URL) {
      return refuse("url must be a short text address.");
    }
    input.url = r.url;
  }
  if (action === "open_url" && !/^https?:\/\//i.test(input.url ?? "")) {
    return refuse("open_url needs an http or https address.");
  }
  return { ok: true, input };
}
