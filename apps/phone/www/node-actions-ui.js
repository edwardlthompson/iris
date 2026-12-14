/**
 * DOM-level remote control for connected device nodes.
 *
 * These actions run inside the app's own webview, on both the Android Capacitor
 * shell and the desktop Tauri shell. They let an agent drive the UI by selector
 * instead of taking a screenshot, guessing coordinates and injecting taps.
 * No `eval` and no arbitrary code execution: only the four structured actions
 * below are accepted, and every selector goes through `querySelector`.
 */
const MAX_SNAPSHOT = 60;
const SNAPSHOT_SELECTOR =
  "button, a[href], input, textarea, select, [role='button'], [data-action]";

function el(doc, selector) {
  if (typeof selector !== "string" || !selector.trim()) {
    throw new Error("selector is required");
  }
  const found = doc.querySelector(selector);
  if (!found) throw new Error(`no element matches ${selector}`);
  return found;
}

function dispatch(node, type) {
  if (typeof node.dispatchEvent !== "function") return;
  const Ctor = globalThis.Event;
  if (typeof Ctor === "function") {
    node.dispatchEvent(new Ctor(type, { bubbles: true }));
  } else {
    node.dispatchEvent({ type, bubbles: true });
  }
}

/** Sets a value through the prototype setter so controlled inputs notice the change. */
function fill(node, text) {
  const value = String(text ?? "");
  let proto = Object.getPrototypeOf(node);
  let setter;
  while (proto && !setter) {
    setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    proto = Object.getPrototypeOf(proto);
  }
  if (setter) setter.call(node, value);
  else node.value = value;
  dispatch(node, "input");
  dispatch(node, "change");
}

function visible(node) {
  if (node.hidden === true) return false;
  const r = typeof node.getBoundingClientRect === "function" ? node.getBoundingClientRect() : null;
  return !(r && r.width === 0 && r.height === 0);
}

function describe(node, i) {
  const tag = String(node.tagName || "node").toLowerCase();
  const id = node.id ? `#${node.id}` : "";
  const label = node.getAttribute?.("aria-label") || node.getAttribute?.("placeholder") || "";
  const text = String(node.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
  const value = node.value != null && tag !== "button" ? ` value="${String(node.value).slice(0, 40)}"` : "";
  return `${i}. <${tag}${id}>${label ? ` [${label}]` : ""}${text ? ` ${text}` : ""}${value}`;
}

function snapshot(doc) {
  const nodes = [...doc.querySelectorAll(SNAPSHOT_SELECTOR)].filter(visible);
  const lines = nodes.slice(0, MAX_SNAPSHOT).map(describe);
  if (nodes.length > MAX_SNAPSHOT) lines.push(`… ${nodes.length - MAX_SNAPSHOT} more`);
  return lines.join("\n") || "(no visible controls)";
}

/**
 * Runs one UI action and returns `{ ok, data?, error? }`.
 * `doc` is injectable so the same code is unit-testable outside a browser.
 */
export function runNodeUiAction(msg, doc = globalThis.document) {
  if (!doc) return { ok: false, error: "no document available" };
  try {
    switch (msg?.action) {
      case "ui_click": {
        const node = el(doc, msg.selector);
        if (typeof node.click === "function") node.click();
        else dispatch(node, "click");
        return { ok: true, data: `Clicked ${msg.selector}` };
      }
      case "ui_fill": {
        const node = el(doc, msg.selector);
        fill(node, msg.text);
        return { ok: true, data: `Filled ${msg.selector}` };
      }
      case "ui_extract": {
        const node = el(doc, msg.selector);
        const text = String(node.innerText ?? node.textContent ?? node.value ?? "").trim();
        return { ok: true, data: text };
      }
      case "ui_snapshot":
        return { ok: true, data: snapshot(doc) };
      default:
        return { ok: false, error: `Unsupported UI action: ${String(msg?.action)}` };
    }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

/** The action names this module handles, exposed for capability reporting. */
export const NODE_UI_ACTIONS = ["ui_click", "ui_fill", "ui_extract", "ui_snapshot"];
