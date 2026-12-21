/** Live slash-command & @-context autocomplete dropdown for the coding chat composer (A-072). */

export const DEFAULT_SLASH_ITEMS = [
  { cmd: "/compact", hint: "Compact session history with optional focus" },
  { cmd: "/context", hint: "Show per-category token breakdown" },
  { cmd: "/doctor", hint: "Run connection & leg diagnostics" },
  { cmd: "/statusline", hint: "Show branch, context %, spend, and loops" },
  { cmd: "/loop", hint: "Repeat a shell command: /loop 60s <cmd>" },
  { cmd: "/goal", hint: "Start a rubric-tracked goal run" },
  { cmd: "/remember", hint: "Save a durable note to repo memory" },
  { cmd: "/plan", hint: "Switch to read-only planning mode" },
  { cmd: "/review", hint: "Review diffs in read-only mode" },
  { cmd: "/security-review", hint: "Audit changed files for security risks" },
  { cmd: "/code-reviewer", hint: "Run the code-reviewer SKILL.md" },
  { cmd: "/test-first-verifier", hint: "Reproduce with failing test first" },
  { cmd: "/bug-triager", hint: "Isolate root cause with minimal patch" },
  { cmd: "/simplify", hint: "Simplify recent diffs for reuse" },
  { cmd: "/verify-ui", hint: "Verify UI changes with screenshots" },
  { cmd: "/pr-steward", hint: "Triage PR status and review comments" },
  { cmd: "/explain-usage", hint: "Explain token and cost spend" },
];

export const DEFAULT_AT_ITEMS = [
  { cmd: "@diff", hint: "Reference current working tree diff" },
  { cmd: "@AGENTS.md", hint: "Reference repo AGENTS.md rules" },
  { cmd: "@BUILD_PLAN.md", hint: "Reference BUILD_PLAN.md" },
  { cmd: "@GAP_LIST.md", hint: "Reference GAP_LIST.md" },
  { cmd: "@package.json", hint: "Reference workspace package.json" },
];

export function matchComposerSuggestions(
  text,
  { slashItems = DEFAULT_SLASH_ITEMS, atItems = DEFAULT_AT_ITEMS } = {},
) {
  const s = String(text || "");
  if (/^\/[a-z0-9-]*$/i.test(s)) {
    const q = s.toLowerCase();
    return {
      trigger: "/",
      tokenStart: 0,
      items: slashItems.filter((it) => it.cmd.toLowerCase().startsWith(q)).slice(0, 8),
    };
  }
  const atMatch = /(^|\s)(@[a-z0-9._/-]*)$/i.exec(s);
  if (atMatch) {
    const token = atMatch[2];
    const q = token.toLowerCase();
    return {
      trigger: "@",
      tokenStart: s.length - token.length,
      items: atItems.filter((it) => it.cmd.toLowerCase().includes(q.slice(1))).slice(0, 8),
    };
  }
  return { trigger: null, tokenStart: 0, items: [] };
}

export function attachComposerAutocomplete(inputEl, { onExtraSlash, onExtraFiles } = {}) {
  if (!inputEl || typeof document === "undefined") return { hide() {} };
  const menu = document.createElement("div");
  menu.className = "slashAutocomplete";
  menu.hidden = true;
  menu.setAttribute("role", "listbox");
  menu.style.cssText =
    "position:fixed;z-index:900;background:var(--surface,#12182b);border:1px solid var(--border,#334155);border-radius:10px;padding:4px;max-height:220px;overflow:auto;min-width:240px;max-width:92vw;box-shadow:0 8px 24px rgba(0,0,0,.45)";
  document.body.appendChild(menu);

  let activeIdx = 0;
  let current = { trigger: null, tokenStart: 0, items: [] };

  const hide = () => {
    menu.hidden = true;
    menu.innerHTML = "";
    current = { trigger: null, tokenStart: 0, items: [] };
  };

  const applyItem = (idx) => {
    const item = current.items[idx];
    if (!item) return;
    const before = inputEl.value.slice(0, current.tokenStart);
    inputEl.value = `${before}${item.cmd} `;
    inputEl.focus();
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    hide();
  };

  const render = () => {
    if (!current.items.length) return hide();
    const r = inputEl.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - 252, r.left))}px`;
    menu.style.bottom = `${Math.max(8, window.innerHeight - r.top + 6)}px`;
    menu.innerHTML = current.items
      .map(
        (it, i) =>
          `<button type="button" role="option" aria-selected="${i === activeIdx}" data-ac-i="${i}" style="display:flex;justify-content:space-between;gap:12px;width:100%;text-align:left;padding:8px 10px;border:0;border-radius:6px;background:${i === activeIdx ? "rgba(56,189,248,.18)" : "transparent"};color:var(--fg,#e2e8f0);cursor:pointer;font-size:13px">` +
          `<strong>${it.cmd.replace(/[<>&]/g, "")}</strong>` +
          `<span style="opacity:.68;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${(it.hint || "").replace(/[<>&]/g, "")}</span></button>`,
      )
      .join("");
    menu.hidden = false;
    menu.querySelectorAll("[data-ac-i]").forEach((btn) =>
      btn.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        applyItem(Number(btn.getAttribute("data-ac-i") || 0));
      }),
    );
  };

  inputEl.addEventListener("input", () => {
    const slashItems = [...DEFAULT_SLASH_ITEMS, ...(onExtraSlash?.() || [])];
    const atItems = [...DEFAULT_AT_ITEMS, ...(onExtraFiles?.() || [])];
    const seen = new Set();
    const uniqSlash = slashItems.filter((x) => !seen.has(x.cmd) && seen.add(x.cmd));
    const seenAt = new Set();
    const uniqAt = atItems.filter((x) => !seenAt.has(x.cmd) && seenAt.add(x.cmd));
    current = matchComposerSuggestions(inputEl.value, { slashItems: uniqSlash, atItems: uniqAt });
    activeIdx = 0;
    render();
  });

  inputEl.addEventListener("keydown", (ev) => {
    if (menu.hidden || !current.items.length) return;
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      activeIdx = (activeIdx + 1) % current.items.length;
      render();
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      activeIdx = (activeIdx - 1 + current.items.length) % current.items.length;
      render();
    } else if (ev.key === "Tab") {
      ev.preventDefault();
      applyItem(activeIdx);
    } else if (ev.key === "Escape") {
      hide();
    }
  });

  inputEl.addEventListener("blur", () => setTimeout(hide, 120));
  return { hide };
}
