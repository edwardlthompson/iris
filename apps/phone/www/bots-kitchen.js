/**
 * Interactive Kitchen Mode for Chef Bot & recipe replies (CB-06 / CB-07 / CB-08):
 * - Parses ```iris-recipe JSON fences OR numbered recipe steps with inline durations.
 * - Renders a thumb-friendly card with a giant "Next Step →" button (64px).
 * - Supports concurrent pinned timers across steps/cards, Screen Wake Lock while cooking,
 *   serving scaling (×0.5 / ×1 / ×2), unit conversions (oz↔g, cup↔ml, °F↔°C),
 *   Save to Cookbook, and chime + vibrate + TTS + background alert callback.
 */
import { escHtml as esc } from "./bots-tab-form.js";

const RECIPE_FENCE_RE = /```iris-recipe\s*\r?\n([\s\S]*?)```/gi;
const DURATION_RE =
  /\b(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?)\s*)?(hours?|hrs?|hr|minutes?|mins?|min|seconds?|secs?|sec)\b/i;
const COOKING_CUE_RE = /\b(?:recipe|preheat|simmer|boil|saut[eé]|bake|roast|whisk|stir|chop|dice|marinate|servings?|ingredients?)\b/i;

/** Extract a timer duration in whole seconds from natural text (e.g. "5 minute timer" -> 300). */
export function parseDurationSeconds(text) {
  const m = DURATION_RE.exec(String(text || ""));
  if (!m) return 0;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val <= 0) return 0;
  const unit = m[3].toLowerCase();
  const mult = unit.startsWith("h") ? 3600 : unit.startsWith("m") ? 60 : 1;
  return Math.max(1, Math.min(24 * 3600, Math.round(val * mult)));
}

/** Format remaining seconds as MM:SS or H:MM:SS. */
export function formatCountdown(totalSec) {
  const s = Math.max(0, Math.ceil(Number(totalSec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
}

/** Scale servings label (e.g. "2 servings" * 2 -> "4 servings"). */
export function scaleServingsLabel(label, factor = 1) {
  const s = String(label || "").trim();
  if (!s || factor === 1) return s;
  return s.replace(/(\d+(?:\.\d+)?)/, (n) => {
    const scaled = Number(n) * factor;
    return Number.isInteger(scaled) ? String(scaled) : scaled.toFixed(1).replace(/\.0$/, "");
  });
}

/** Convert common kitchen units (`oz`, `g`, `cup`, `ml`, `F`, `C`). */
export function convertKitchenUnit(value, unit) {
  const v = Number(value);
  if (!Number.isFinite(v)) return "";
  switch (String(unit || "").toLowerCase()) {
    case "oz":
      return `${(v * 28.3495).toFixed(1)} g`;
    case "g":
      return `${(v / 28.3495).toFixed(2)} oz`;
    case "cup":
      return `${Math.round(v * 236.588)} ml`;
    case "ml":
      return `${(v / 236.588).toFixed(2)} cup`;
    case "f":
      return `${Math.round(((v - 32) * 5) / 9)} °C`;
    case "c":
      return `${Math.round((v * 9) / 5 + 32)} °F`;
    default:
      return "";
  }
}

function normalizeStep(raw) {
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text) return null;
    const secs = parseDurationSeconds(text);
    return { text, timerSeconds: secs, timerLabel: secs ? formatCountdown(secs) : "" };
  }
  const text = String(raw?.text || "").trim();
  if (!text) return null;
  const explicit = Number(raw?.timerSeconds);
  const secs =
    Number.isFinite(explicit) && explicit > 0 ? Math.round(explicit) : parseDurationSeconds(text);
  return {
    text,
    timerSeconds: secs,
    timerLabel: String(raw?.timerLabel || (secs ? formatCountdown(secs) : "")).trim(),
  };
}

/** Extract interactive recipe objects from a bot reply (fenced JSON first, numbered steps fallback). */
export function extractRecipeCards(text) {
  const src = String(text ?? "");
  const out = [];
  for (const m of src.matchAll(RECIPE_FENCE_RE)) {
    try {
      const parsed = JSON.parse(m[1]);
      const steps = (Array.isArray(parsed?.steps) ? parsed.steps : [])
        .map(normalizeStep)
        .filter(Boolean);
      if (!steps.length) continue;
      out.push({
        title: String(parsed?.title || "Recipe").trim().slice(0, 80),
        servings: parsed?.servings ? String(parsed.servings).slice(0, 24) : "",
        budgetUsd: Number.isFinite(Number(parsed?.budgetUsd)) ? Number(parsed.budgetUsd) : null,
        storeSummary: parsed?.storeSummary ? String(parsed.storeSummary).slice(0, 120) : "",
        steps,
      });
    } catch {
      /* ignore malformed fence */
    }
  }
  if (out.length) return out;
  if (!COOKING_CUE_RE.test(src)) return [];
  const numbered = [...src.matchAll(/^\s*(\d+)[.)]\s+(.+)$/gm)]
    .map((m) => normalizeStep(m[2]))
    .filter(Boolean);
  if (numbered.length < 2) return [];
  const heading = /^#{1,3}\s+(.{3,72})$/m.exec(src)?.[1]?.trim() || "Kitchen Steps";
  return [{ title: heading, servings: "", budgetUsd: null, storeSummary: "", steps: numbered }];
}

/** Strip raw ```iris-recipe blocks before markdown rendering so recipes don't print raw JSON. */
export function stripRecipeFences(text) {
  return String(text ?? "").replace(RECIPE_FENCE_RE, "").trim();
}

/** Render interactive Kitchen Mode HTML card(s) for any recipe in reply `msgIdx`. */
export function kitchenCardsHtml(text, msgIdx = 0) {
  const recipes = extractRecipeCards(text);
  if (!recipes.length) return "";
  return recipes
    .map((r, ri) => {
      const cid = `km-${msgIdx}-${ri}`;
      const meta = [
        r.servings ? `🍽️ <span data-km-servings>${esc(r.servings)}</span>` : "",
        r.budgetUsd != null ? `💸 <span data-km-budget>$${r.budgetUsd.toFixed(2)}</span>` : "",
        r.storeSummary ? `🛒 ${esc(r.storeSummary)}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const encoded = esc(JSON.stringify(r));
      const first = r.steps[0];
      const timerHint = first.timerSeconds
        ? `⏱️ ${formatCountdown(first.timerSeconds)} timer starts on this step`
        : "";
      return (
        `<section class="kmCard" data-km-id="${cid}" data-km-recipe="${encoded}" aria-label="Kitchen Mode: ${esc(r.title)}">` +
        `<div class="kmHead"><span class="kmTitle">👨‍🍳 ${esc(r.title)}</span>` +
        `<span class="kmCount" data-km-count>Step 1 of ${r.steps.length}</span></div>` +
        (meta ? `<div class="kmMeta">${meta}</div>` : "") +
        `<div class="kmScaleRow">` +
        `<button type="button" class="kmScaleBtn" data-km-act="scale" data-km-factor="0.5" data-km-id="${cid}">×0.5</button>` +
        `<button type="button" class="kmScaleBtn on" data-km-act="scale" data-km-factor="1" data-km-id="${cid}">×1</button>` +
        `<button type="button" class="kmScaleBtn" data-km-act="scale" data-km-factor="2" data-km-id="${cid}">×2</button>` +
        `<button type="button" class="kmScaleBtn" data-km-act="saveRecipe" data-km-id="${cid}">💾 Save</button>` +
        `</div>` +
        `<div class="kmStep" data-km-step>${esc(first.text)}</div>` +
        `<div class="kmTimerHint" data-km-hint${timerHint ? "" : " hidden"}>${esc(timerHint)}</div>` +
        `<div class="kmTimer" data-km-timer hidden>` +
        `<span class="kmTimeVal" data-km-time>00:00</span>` +
        `<div class="kmTimerBtns">` +
        `<button type="button" class="kmSmallBtn" data-km-act="toggleTimer" data-km-id="${cid}">Pause</button>` +
        `<button type="button" class="kmSmallBtn" data-km-act="addMin" data-km-id="${cid}">+1m</button>` +
        `<button type="button" class="kmSmallBtn" data-km-act="clearTimer" data-km-id="${cid}">Clear</button>` +
        `</div></div>` +
        `<div class="kmPinTray" data-km-pins hidden></div>` +
        `<button type="button" class="kmNextBtn" data-km-act="next" data-km-id="${cid}">` +
        `${r.steps.length > 1 ? "Next Step →" : "Done ✓"}</button>` +
        `<div class="kmSubRow">` +
        `<button type="button" class="kmSmallBtn" data-km-act="prev" data-km-id="${cid}">← Prev</button>` +
        `<button type="button" class="kmSmallBtn" data-km-act="read" data-km-id="${cid}">🔊 Read</button>` +
        `<button type="button" class="kmSmallBtn" data-km-act="reset" data-km-id="${cid}">Reset</button>` +
        `</div>` +
        `<details class="kmConv"><summary>⚖️ Unit converter</summary>` +
        `<div class="dsControls">` +
        `<input type="number" step="any" value="1" class="uxInput dsSel" data-km-cval="${cid}" aria-label="Value to convert">` +
        `<select class="uxInput dsSel" data-km-cunit="${cid}" aria-label="Unit">` +
        `<option value="oz">oz → g</option><option value="g">g → oz</option>` +
        `<option value="cup">cup → ml</option><option value="ml">ml → cup</option>` +
        `<option value="f">°F → °C</option><option value="c">°C → °F</option>` +
        `</select><span class="kmConvOut" data-km-cout="${cid}">28.3 g</span></div></details>` +
        `</section>`
      );
    })
    .join("");
}

function playKitchenAlarm() {
  try {
    globalThis.navigator?.vibrate?.([250, 120, 250, 120, 400]);
  } catch {
    /* ignore */
  }
  try {
    if (typeof AudioContext !== "function") return;
    const ctx = new AudioContext();
    [0, 0.28, 0.56].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.14, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.24);
    });
  } catch {
    /* ignore */
  }
}

/** Attach delegated Kitchen Mode step + concurrent multi-timer + wake-lock behavior inside `rootEl`. */
export function createKitchenController(
  rootEl,
  { speak = null, onSaveRecipe = null, onTimerAlert = null } = {},
) {
  const states = new Map();
  let tickTimer = null;
  let wakeSentinel = null;

  const syncWakeLock = (active) => {
    const wl = globalThis.navigator?.wakeLock;
    if (!wl?.request) return;
    if (active && !wakeSentinel) {
      wl.request("screen")
        .then((s) => {
          wakeSentinel = s;
        })
        .catch(() => {});
    } else if (!active && wakeSentinel) {
      Promise.resolve(wakeSentinel.release?.()).catch(() => {});
      wakeSentinel = null;
    }
  };

  const paintCard = (cid) => {
    const card = rootEl.querySelector(`[data-km-id="${cid}"]`);
    const st = states.get(cid);
    if (!card || !st) return;
    const step = st.recipe.steps[st.idx] || st.recipe.steps[0];
    const countEl = card.querySelector("[data-km-count]");
    const stepEl = card.querySelector("[data-km-step]");
    const hintEl = card.querySelector("[data-km-hint]");
    const timerBox = card.querySelector("[data-km-timer]");
    const timeEl = card.querySelector("[data-km-time]");
    const pinTray = card.querySelector("[data-km-pins]");
    const nextBtn = card.querySelector('[data-km-act="next"]');
    const toggleBtn = card.querySelector('[data-km-act="toggleTimer"]');
    const servEl = card.querySelector("[data-km-servings]");
    const budEl = card.querySelector("[data-km-budget]");

    if (countEl) countEl.textContent = `Step ${st.idx + 1} of ${st.recipe.steps.length}`;
    if (stepEl) stepEl.textContent = step.text;
    if (servEl && st.recipe.servings) servEl.textContent = scaleServingsLabel(st.recipe.servings, st.scale);
    if (budEl && st.recipe.budgetUsd != null) {
      budEl.textContent = `$${(st.recipe.budgetUsd * st.scale).toFixed(2)}`;
    }
    card.querySelectorAll("[data-km-factor]").forEach((b) => {
      b.classList.toggle("on", Number(b.getAttribute("data-km-factor")) === st.scale);
    });
    if (nextBtn) {
      nextBtn.textContent =
        st.idx + 1 < st.recipe.steps.length
          ? `Next Step (${st.idx + 2}/${st.recipe.steps.length}) →`
          : "All steps done ✓";
    }
    const curTimer = st.timers.find((t) => t.stepIdx === st.idx) || st.timers[0] || null;
    if (timerBox) {
      timerBox.hidden = !curTimer;
      timerBox.classList.toggle("done", Boolean(curTimer?.done));
    }
    if (timeEl && curTimer) {
      timeEl.textContent = curTimer.done
        ? `⏰ Step ${curTimer.stepIdx + 1} DONE!`
        : `⏱️ ${curTimer.label}: ${formatCountdown(curTimer.remSec)}`;
    }
    if (toggleBtn && curTimer) toggleBtn.textContent = curTimer.paused ? "Resume" : "Pause";
    if (pinTray) {
      const extras = st.timers.filter((t) => t !== curTimer);
      pinTray.hidden = !extras.length;
      pinTray.textContent = extras
        .map((t) => `${t.label}: ${t.done ? "DONE" : formatCountdown(t.remSec)}`)
        .join(" · ");
    }
    if (hintEl) {
      const hasThisTimer = st.timers.some((t) => t.stepIdx === st.idx);
      const showHint = !hasThisTimer && step.timerSeconds > 0;
      hintEl.hidden = !showHint;
      if (showHint) hintEl.textContent = `⏱️ ${formatCountdown(step.timerSeconds)} timer available`;
    }
  };

  const ensureTick = () => {
    syncWakeLock(true);
    if (tickTimer) return;
    tickTimer = setInterval(() => {
      let anyRunning = false;
      for (const [cid, st] of states) {
        let changed = false;
        for (const t of st.timers) {
          if (t.paused || t.remSec <= 0) continue;
          anyRunning = true;
          t.remSec = Math.max(0, t.remSec - 1);
          changed = true;
          if (t.remSec === 0) {
            t.done = true;
            playKitchenAlarm();
            const stepText = t.label || `Step ${t.stepIdx + 1}`;
            speak?.(`Timer done for ${stepText}`);
            onTimerAlert?.({ title: st.recipe.title, stepText });
          }
        }
        if (changed) paintCard(cid);
      }
      if (!anyRunning) {
        clearInterval(tickTimer);
        tickTimer = null;
        syncWakeLock(false);
      }
    }, 1000);
  };

  const stateFor = (cid, card) => {
    let st = states.get(cid);
    if (!st) {
      const recipe = JSON.parse(card.getAttribute("data-km-recipe") || "{}");
      st = { recipe, idx: 0, scale: 1, timers: [] };
      states.set(cid, st);
    }
    return st;
  };

  const startStepTimer = (st) => {
    const step = st.recipe.steps[st.idx];
    const secs = step?.timerSeconds || 0;
    if (secs <= 0) return;
    const existing = st.timers.find((t) => t.stepIdx === st.idx);
    if (existing) {
      existing.remSec = secs;
      existing.paused = false;
      existing.done = false;
    } else {
      st.timers.push({
        stepIdx: st.idx,
        label: step.timerLabel || `Step ${st.idx + 1}`,
        remSec: secs,
        paused: false,
        done: false,
      });
    }
    ensureTick();
  };

  const updateConverter = (cid) => {
    const valEl = rootEl.querySelector(`[data-km-cval="${cid}"]`);
    const unitEl = rootEl.querySelector(`[data-km-cunit="${cid}"]`);
    const outEl = rootEl.querySelector(`[data-km-cout="${cid}"]`);
    if (valEl && unitEl && outEl) outEl.textContent = convertKitchenUnit(valEl.value, unitEl.value);
  };

  rootEl.addEventListener("input", (ev) => {
    const cid = ev.target?.getAttribute?.("data-km-cval");
    if (cid) updateConverter(cid);
  });
  rootEl.addEventListener("change", (ev) => {
    const cid = ev.target?.getAttribute?.("data-km-cunit");
    if (cid) updateConverter(cid);
  });

  rootEl.addEventListener("click", (ev) => {
    const btn = ev.target?.closest?.("[data-km-act]");
    if (!btn) return;
    const cid = btn.getAttribute("data-km-id");
    const act = btn.getAttribute("data-km-act");
    const card = cid ? rootEl.querySelector(`[data-km-id="${cid}"]`) : null;
    if (!cid || !card) return;
    const st = stateFor(cid, card);
    if (act === "next") {
      if (st.idx + 1 < st.recipe.steps.length) {
        st.idx += 1;
        startStepTimer(st);
        speak?.(`Step ${st.idx + 1}. ${st.recipe.steps[st.idx].text}`);
      }
    } else if (act === "prev") {
      if (st.idx > 0) st.idx -= 1;
    } else if (act === "reset") {
      st.idx = 0;
      st.timers = [];
      syncWakeLock(false);
    } else if (act === "read") {
      speak?.(st.recipe.steps[st.idx]?.text || "");
    } else if (act === "scale") {
      st.scale = Number(btn.getAttribute("data-km-factor")) || 1;
    } else if (act === "saveRecipe") {
      onSaveRecipe?.(st.recipe);
      btn.textContent = "Saved ✓";
    } else if (act === "toggleTimer") {
      const cur = st.timers.find((t) => t.stepIdx === st.idx) || st.timers[0];
      if (cur) {
        cur.paused = !cur.paused;
        if (!cur.paused && cur.remSec > 0) ensureTick();
      }
    } else if (act === "addMin") {
      const cur = st.timers.find((t) => t.stepIdx === st.idx) || st.timers[0];
      if (cur) {
        cur.remSec += 60;
        cur.done = false;
        cur.paused = false;
        ensureTick();
      }
    } else if (act === "clearTimer") {
      const cur = st.timers.find((t) => t.stepIdx === st.idx) || st.timers[0];
      st.timers = st.timers.filter((t) => t !== cur);
      if (!st.timers.length) syncWakeLock(false);
    }
    paintCard(cid);
  });

  return {
    getState: (cid) => states.get(cid) || null,
  };
}
