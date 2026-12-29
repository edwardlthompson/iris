/** The microphone button in the composer: tap to dictate into the message box, tap again to stop. */
import { createMicMeterController, micMeterHtml } from "./mic-meter.js";
import { createSttStabilizer } from "./stt-stabilizer.js";
import { dictationActive, joinDictation, startDictation, stopDictation, voiceSupported } from "./voice.js";
import {
  desktopDictationAvailable,
  listMics,
  recordingNow,
  savedMic,
  saveMic,
  startDesktopDictation,
  stopDesktopDictation,
} from "./voice-desktop.js";

export function bindVoice({ cleanup = null } = {}) {
  const btn = document.getElementById("dictate");
  const box = document.getElementById("text");
  if (!btn || !box) return;
  if (!voiceSupported()) {
    btn.hidden = true;
    return;
  }

  // Visible line + shared green -> yellow -> red VU clipping meter under the message box (STT-08).
  const note = document.createElement("div");
  note.id = "dictateNote";
  note.setAttribute("role", "status");
  const meterWrap = document.createElement("div");
  meterWrap.innerHTML = micMeterHtml("codeMicMeter");
  const meterEl = meterWrap.firstElementChild;
  const boxRow = box.closest(".textWrap") || box;
  boxRow.insertAdjacentElement("afterend", note);
  if (meterEl) note.insertAdjacentElement("afterend", meterEl);
  const micMeter = createMicMeterController(meterEl);
  const stabilizer = createSttStabilizer();
  let noteTimer = null;
  const say = (text, { err = false, sticky = false } = {}) => {
    clearTimeout(noteTimer);
    note.textContent = text;
    note.classList.toggle("err", err);
    if (text && !err && !sticky) noteTimer = setTimeout(() => (note.textContent = ""), 6000);
  };

  let base = "";
  const show = (spoken) => {
    box.value = joinDictation(base, spoken);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const showWithUndo = (rawValue, cleanedValue, method) => {
    clearTimeout(noteTimer);
    note.textContent = "";
    note.classList.remove("err");
    note.classList.add("uxSttStatus");
    const msg = document.createElement("span");
    msg.textContent = method === "llm" ? "✨ Transcript cleaned up" : "Cleaned up";
    const undo = document.createElement("button");
    undo.type = "button";
    undo.className = "uxSttUndo";
    undo.textContent = "Undo";
    undo.addEventListener("click", () => {
      if (box.value === cleanedValue) {
        box.value = rawValue;
        base = rawValue;
        box.dispatchEvent(new Event("input", { bubbles: true }));
      }
      say("");
    });
    note.append(msg, undo);
    noteTimer = setTimeout(() => say(""), 15000);
  };
  const runCleanup = async (capturedBase, rawSpoken) => {
    if (!cleanup || !rawSpoken?.trim()) return;
    const beforeValue = box.value;
    say("Polishing transcript…", { sticky: true });
    try {
      const res = await cleanup(rawSpoken);
      if (box.value !== beforeValue) {
        say("");
        return;
      }
      const polished = String(res?.text || "").trim();
      if (res?.changed && polished) {
        const nextValue = joinDictation(capturedBase, polished);
        box.value = nextValue;
        base = nextValue;
        box.dispatchEvent(new Event("input", { bubbles: true }));
        showWithUndo(beforeValue, nextValue, res.method);
        return;
      }
    } catch {
      /* keep raw transcript untouched on cleanup failure */
    }
    say("");
  };
  const finish = () => {
    btn.classList.remove("listening");
    btn.setAttribute("aria-pressed", "false");
    micMeter.show(false);
    stabilizer.reset();
    base = box.value;
  };

  if (desktopDictationAvailable()) {
    bindDesktop({ btn, box, say, show, finish, micMeter, stabilizer, runCleanup, setBase: (v) => (base = v), getBase: () => base });
    return;
  }

  btn.addEventListener("click", async () => {
    if (dictationActive()) {
      stopDictation();
      return;
    }
    base = box.value;
    const capturedBase = base;
    stabilizer.reset();
    btn.classList.add("listening");
    btn.setAttribute("aria-pressed", "true");
    micMeter.show(true);
    say("Listening. Tap Dictate again to stop.", { sticky: true });
    await startDictation({
      onPartial: (text) => show(stabilizer.push(text).full),
      onLevel: (reading) => micMeter.update(reading),
      onFinal: (text) => {
        const finalText = stabilizer.finalize(text).full;
        if (finalText) show(finalText);
        finish();
        if (finalText) void runCleanup(capturedBase, finalText);
        else say("");
      },
      onError: (msg) => {
        finish();
        say(msg, { err: true });
      },
    });
    finish();
  });
}

/** The desktop app: the chosen microphone, green -> yellow -> red VU meter, live partials, and right-click picker. */
function bindDesktop({ btn, box, say, show, finish, micMeter, stabilizer, runCleanup, setBase, getBase }) {
  let menu = null;
  const closeMenu = () => {
    menu?.remove();
    menu = null;
    document.removeEventListener("pointerdown", onAway, true);
  };
  const onAway = (ev) => {
    if (menu && !menu.contains(ev.target) && ev.target !== btn) closeMenu();
  };

  // True while the last recording is being recognized. A tap in that time does nothing, so a second
  // recording cannot start over the first one's result.
  let recognizing = false;
  btn.addEventListener("click", async () => {
    closeMenu();
    if (recognizing) return;
    if (recordingNow()) {
      recognizing = true;
      micMeter.show(false);
      say("Finalizing…", { sticky: true });
      const capturedBase = getBase();
      let finalText = "";
      try {
        const text = await stopDesktopDictation();
        finalText = stabilizer.finalize(text).full;
        if (finalText) show(finalText);
        say(finalText ? "" : "Nothing was heard. Check the microphone: right-click Dictate to choose it.", {
          err: !finalText,
        });
      } catch (e) {
        say(String(e?.message || e), { err: true });
      } finally {
        recognizing = false;
      }
      finish();
      setBase(box.value);
      if (finalText) void runCleanup(capturedBase, finalText);
      return;
    }
    setBase(box.value);
    stabilizer.reset();
    btn.classList.add("listening");
    btn.setAttribute("aria-pressed", "true");
    micMeter.show(true);
    const pick = savedMic();
    try {
      const label = await startDesktopDictation({
        deviceId: pick?.id || null,
        onLevel: (reading) => micMeter.update(reading),
        onPartial: (text) => show(stabilizer.push(text).full),
      });
      say(`Listening on ${label || pick?.label || "the default microphone"}. Tap Dictate again to stop.`, {
        sticky: true,
      });
    } catch (e) {
      finish();
      say(String(e?.message || e), { err: true });
    }
  });

  // Right-click the microphone to choose the input, like the picker in other apps.
  btn.addEventListener("contextmenu", async (ev) => {
    ev.preventDefault();
    closeMenu();
    const mics = await listMics();
    const current = savedMic();
    menu = document.createElement("div");
    menu.id = "micMenu";
    menu.setAttribute("role", "menu");
    const head = document.createElement("div");
    head.className = "micHead";
    head.textContent = "Microphone for dictation";
    menu.appendChild(head);
    const add = (label, mic) => {
      const selected = mic ? current?.id === mic.id : !current;
      const item = document.createElement("button");
      item.type = "button";
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", String(selected));
      item.textContent = `${selected ? "✓" : "   "} ${label}`;
      item.addEventListener("click", () => {
        saveMic(mic);
        closeMenu();
        say(mic ? `Dictation will use: ${mic.label}` : "Dictation will use the system default microphone.");
      });
      menu.appendChild(item);
    };
    add("System default", null);
    for (const m of mics) add(m.label, m);
    if (!mics.length) {
      const none = document.createElement("div");
      none.className = "micHead";
      none.textContent = "No microphones found.";
      menu.appendChild(none);
    }
    document.body.appendChild(menu);
    const r = btn.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 300))}px`;
    menu.style.bottom = `${window.innerHeight - r.top + 8}px`;
    document.addEventListener("pointerdown", onAway, true);
  });
}
