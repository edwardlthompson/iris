/** The microphone button in the composer: tap to dictate into the message box, tap again to stop. */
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

/** A ten-step bar for the input level, so the user can see whether the chosen microphone hears them. */
function meter(level) {
  const n = Math.round(level * 10);
  return "█".repeat(n) + "░".repeat(10 - n);
}

export function bindVoice() {
  const btn = document.getElementById("dictate");
  const box = document.getElementById("text");
  if (!btn || !box) return;
  if (!voiceSupported()) {
    btn.hidden = true;
    return;
  }

  // A visible line under the message box: says when Iris is listening, and why dictation stopped.
  const note = document.createElement("div");
  note.id = "dictateNote";
  note.setAttribute("role", "status");
  // The note goes below the message box row, not inside it: inside the row it would squeeze the box.
  const boxRow = box.closest(".textWrap") || box;
  boxRow.insertAdjacentElement("afterend", note);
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
  const finish = () => {
    btn.classList.remove("listening");
    btn.setAttribute("aria-pressed", "false");
    base = box.value;
  };

  if (desktopDictationAvailable()) {
    bindDesktop({ btn, box, say, show, finish, setBase: (v) => (base = v) });
    return;
  }

  btn.addEventListener("click", async () => {
    if (dictationActive()) {
      stopDictation();
      return;
    }
    base = box.value;
    btn.classList.add("listening");
    btn.setAttribute("aria-pressed", "true");
    say("Listening. Tap Dictate again to stop.", { sticky: true });
    await startDictation({
      onPartial: (text) => show(text),
      onFinal: (text) => {
        if (text) show(text);
        finish();
        say("");
      },
      onError: (msg) => {
        finish();
        say(msg, { err: true });
      },
    });
    finish();
  });
}

/** The desktop app: the chosen microphone, a level meter while listening, and a right-click picker. */
function bindDesktop({ btn, box, say, show, finish, setBase }) {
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
      say("Recognizing…", { sticky: true });
      try {
        const text = await stopDesktopDictation();
        if (text) show(text);
        say(text ? "" : "Nothing was heard. Check the microphone: right-click Dictate to choose it.", {
          err: !text,
        });
      } catch (e) {
        say(String(e?.message || e), { err: true });
      } finally {
        recognizing = false;
      }
      finish();
      setBase(box.value);
      return;
    }
    setBase(box.value);
    btn.classList.add("listening");
    btn.setAttribute("aria-pressed", "true");
    const pick = savedMic();
    let shown = -1;
    try {
      const label = await startDesktopDictation({
        deviceId: pick?.id || null,
        onLevel: (level) => {
          const n = Math.round(level * 10);
          if (n === shown) return;
          shown = n;
          say(`Listening on ${pick?.label || "the default microphone"} ${meter(level)}`, { sticky: true });
        },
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
