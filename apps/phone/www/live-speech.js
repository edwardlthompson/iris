/**
 * What the Live view reads aloud. A host event becomes a short spoken line, in the same category the filter
 * uses, so the read-aloud follows the checkboxes: only the kinds of output that are checked are spoken.
 * Streamed text is cut into sentences, so speech starts while the reply is still coming. Pure, so it is tested in node.
 */
import { esc } from "./live-feed-blocks.js";
import { categoryOf } from "./live-filter.js";
import {
  CHANNELS,
  DEFAULT_CHANNEL,
  DEFAULT_NEURAL_VOICE,
  NEURAL_VOICES,
  QUALITIES,
  accentChoices,
  languageChoices,
  resolveDevicePick,
  voicesIn,
} from "./tts-voices.js";
import { KEEP_UP_CPS } from "./stream-reveal.js";

/** The stream item kind for each host event kind (the filter sorts items by these). */
const ITEM_KIND = {
  turn: "prompt",
  start: "start",
  thought: "thought",
  tool: "tool",
  edit: "edit",
  result: "result",
  end: "end",
  note: "note",
  sent: "sent",
};

/** The longest text kept back while waiting for a sentence end. Past this it is spoken as it is. */
const MAX_HELD = 400;

function baseName(path) {
  const s = String(path || "");
  return s.split(/[\\/]/).pop() || s;
}

/** Cuts text at its last sentence end, so the part before it can be spoken. Returns what is ready and what is held. */
export function takeSentences(text) {
  const s = String(text || "");
  const cut = Math.max(
    s.lastIndexOf("."),
    s.lastIndexOf("!"),
    s.lastIndexOf("?"),
    s.lastIndexOf("\n"),
  );
  if (cut < 0) {
    return s.length > MAX_HELD ? { ready: s, rest: "" } : { ready: "", rest: s };
  }
  return { ready: s.slice(0, cut + 1), rest: s.slice(cut + 1) };
}

/**
 * The line a host event reads as, or null when it is not spoken. Streamed reply text and thinking are not
 * handled here; the narrator cuts them into sentences first.
 */
export function lineFor(ev) {
  switch (ev?.kind) {
    case "turn":
      return ev.prompt ? `New request: ${String(ev.prompt)}` : null;
    case "tool": {
      const what = [ev.verb, ev.target || ev.name].filter(Boolean).join(" ").trim();
      return what ? what : null;
    }
    case "edit": {
      const file = baseName(ev.file || ev.path);
      const summary = String(ev.summary || ev.text || "").trim();
      if (!file && !summary) return null;
      return file ? `Changed ${file}${summary ? `: ${summary}` : ""}` : summary;
    }
    case "result":
      return ev.ok === false && ev.text ? `Failed: ${String(ev.text)}` : null;
    case "sent":
      return ev.text ? String(ev.text) : null;
    case "note":
      return ev.text ? String(ev.text) : null;
    case "end": {
      const secs = Number(ev.elapsedMs) > 0 ? Math.round(Number(ev.elapsedMs) / 1000) : 0;
      return secs ? `Done in ${secs} seconds.` : "Done.";
    }
    default:
      return null;
  }
}

/**
 * A narrator for one Live view. feed(ev) returns the lines to speak now, as { category, text }. The lines follow
 * the filter: isOn(category) says whether a category is read. Held text is spoken at the next event or at the end.
 */
export function createNarrator(isOn) {
  const held = { text: "", thinking: "" };
  const heldPart = (part) => (part === "thinking" ? "thinking" : "text");

  function drain(part) {
    const key = heldPart(part);
    const text = held[key];
    held[key] = "";
    return text.trim()
      ? [
          {
            category: categoryOf({
              kind: "thought",
              part: key === "thinking" ? "thinking" : "text",
            }),
            text: text.trim(),
          },
        ]
      : [];
  }

  function drainAll() {
    return [...drain("text"), ...drain("thinking")];
  }

  function keep(out) {
    return out.filter((line) => isOn(line.category));
  }

  return {
    feed(ev) {
      if (ev?.kind === "thought") {
        const key = heldPart(ev.part);
        held[key] += String(ev.text || "");
        const { ready, rest } = takeSentences(held[key]);
        held[key] = rest;
        return keep(
          ready.trim()
            ? [{ category: categoryOf({ kind: "thought", part: key }), text: ready.trim() }]
            : [],
        );
      }
      const out = drainAll();
      const kind = ITEM_KIND[ev?.kind];
      const text = lineFor(ev);
      if (kind && text) out.push({ category: categoryOf({ kind }), text });
      return keep(out);
    },
    /** The held text, read at the end of a turn. */
    flush() {
      return keep(drainAll());
    },
  };
}

/** The Read aloud controls, shown under the filter checkboxes. Voices are the device's, or the neural ones. */
export function speechPanelHtml({ on, catchUp = false, settings, deviceVoices = [], native = false }) {
  // On the Android app there is one choice: the device's own voice. Quality, the server address and the
  // Voices sheet only appear on the desktop.
  const quality = !native && settings.quality === "neural" ? "neural" : "device";
  // Read aloud has two reading speeds: Normal speed, and Keep up at the pace the text is typed at. Shown only with read aloud on.
  const catchUpHtml = on
    ? `<div class="leSpeechPace" role="radiogroup" aria-label="Reading speed">` +
      `<label class="leFilterRow"><input type="radio" name="le-tts-pace" value="normal" data-le-tts-pace${catchUp ? "" : " checked"}>` +
      `<span class="leFilterName">Normal speed</span></label>` +
      `<label class="leFilterRow"><input type="radio" name="le-tts-pace" value="keepup" data-le-tts-pace${catchUp ? " checked" : ""}>` +
      `<span class="leFilterName">Keep up · ${KEEP_UP_CPS} characters a second</span></label>` +
      `<p class="leSpeechHint">Keep up reads at ${KEEP_UP_CPS} characters a second, the pace the text is typed at, so the voice stays near it. It may sound rushed.</p>` +
      `</div>`
    : "";
  if (native) {
    return (
      `<div class="leSpeech" data-le-speech role="group" aria-label="Read aloud">` +
      `<label class="leFilterRow leSpeechOn"><input type="checkbox" data-le-tts-on${on ? " checked" : ""}>` +
      `<span class="leFilterName">Read aloud</span></label>` +
      catchUpHtml +
      `<div data-le-tts-pick>${voicePickHtml(quality, settings, deviceVoices)}</div>` +
      `<label class="leSpeechField"><span>Channel</span><select data-le-tts-channel>${channelOptionsHtml(settings.channel)}</select></label>` +
      `<div class="leFilterTop"><button type="button" class="leFilterLink" data-le-tts-test>Test voice</button></div>` +
      `<p class="leSpeechHint">Reads the kinds of output checked above with this phone's own voice. Pick the channel whose volume the voice follows.</p>` +
      `</div>`
    );
  }
  const qualityOpts = QUALITIES.map(
    (q) => `<option value="${q.id}"${q.id === quality ? " selected" : ""}>${esc(q.label)}</option>`,
  ).join("");
  return (
    `<div class="leSpeech" data-le-speech role="group" aria-label="Read aloud">` +
    `<label class="leFilterRow leSpeechOn"><input type="checkbox" data-le-tts-on${on ? " checked" : ""}>` +
    `<span class="leFilterName">Read aloud</span></label>` +
    catchUpHtml +
    `<label class="leSpeechField"><span>Quality</span><select data-le-tts-quality>${qualityOpts}</select></label>` +
    `<div data-le-tts-pick>${voicePickHtml(quality, settings, deviceVoices)}</div>` +
    `<label class="leSpeechField"><span>Local speech server</span>` +
    `<input type="url" inputmode="url" data-le-tts-url value="${esc(settings.url || "")}" ` +
    `placeholder="http://127.0.0.1:8880/v1/audio/speech"></label>` +
    `<div class="leFilterTop"><button type="button" class="leFilterLink" data-le-tts-test>Test voice</button><button type="button" class="leFilterLink" data-le-voices>Get better voices…</button></div>` +
    `<p class="leSpeechHint">Reads the kinds of output checked above. Neural needs a local speech server address; without one it uses the device voice.</p>` +
    `</div>`
  );
}

/**
 * The voice part of the panel, also redrawn when a choice changes. Device voices are picked in three steps:
 * language, then accent, then voice name. Neural voices are one list.
 */
export function voicePickHtml(quality, settings, deviceVoices = []) {
  if (quality === "neural" || !deviceVoices.length) {
    return `<label class="leSpeechField"><span>Voice</span><select data-le-tts-voice>${voiceOptionsHtml(quality, settings, deviceVoices)}</select></label>`;
  }
  const pick = resolveDevicePick(deviceVoices, settings);
  const languages = languageChoices(deviceVoices);
  const accents = accentChoices(deviceVoices, pick.deviceLang);
  const voices = voicesIn(deviceVoices, pick.deviceLang, pick.deviceAccent);
  return (
    selectFieldHtml("Language", "data-le-tts-lang", languages, pick.deviceLang) +
    selectFieldHtml("Accent", "data-le-tts-accent", accents, pick.deviceAccent) +
    `<label class="leSpeechField"><span>Voice</span><select data-le-tts-voice>${voiceOptionsHtml("device", { ...settings, deviceVoice: pick.deviceVoice }, voices)}</select></label>`
  );
}

function selectFieldHtml(label, attr, options, chosen) {
  const opts = options
    .map(
      (o) =>
        `<option value="${esc(o.code)}"${o.code === chosen ? " selected" : ""}>${esc(o.label)}</option>`,
    )
    .join("");
  return `<label class="leSpeechField"><span>${label}</span><select ${attr}>${opts}</select></label>`;
}

/** The audio channel choices. The saved one is selected; an unknown one shows as the default. */
export function channelOptionsHtml(chosen = DEFAULT_CHANNEL) {
  const picked = CHANNELS.some((c) => c.id === chosen) ? chosen : DEFAULT_CHANNEL;
  return CHANNELS.map(
    (c) =>
      `<option value="${esc(c.id)}"${c.id === picked ? " selected" : ""}>${esc(c.label)}</option>`,
  ).join("");
}

/** The voice choices for a quality: the neural voices, or the device voices (or one default when none are loaded). */
export function voiceOptionsHtml(quality, settings, deviceVoices = []) {
  if (quality === "neural") {
    const chosen = settings.neuralVoice || DEFAULT_NEURAL_VOICE;
    return NEURAL_VOICES.map(
      (v) =>
        `<option value="${esc(v.id)}"${v.id === chosen ? " selected" : ""}>${esc(v.label)}</option>`,
    ).join("");
  }
  if (!deviceVoices.length) return `<option value="">Default device voice</option>`;
  const chosen = settings.deviceVoice || deviceVoices[0].name;
  return deviceVoices
    .map(
      (v) =>
        `<option value="${esc(v.name)}"${v.name === chosen ? " selected" : ""}>${esc(v.name)}</option>`,
    )
    .join("");
}
