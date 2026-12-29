/**
 * LocalAgreement-2 incremental transcript stabilizer (STT-03).
 * Adapted from the MIT `ufal/whisper_streaming` / `WhisperLiveKit` local-agreement pattern:
 * commits the longest common word prefix agreed upon by two consecutive hypotheses while
 * letting the unstable tail revise smoothly without UI jitter or duplicated words.
 */

function tokenize(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function normWord(w) {
  return w.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, "");
}

export function createSttStabilizer() {
  let committed = [];
  let prevTail = [];
  let tail = [];

  function snapshot() {
    const c = committed.join(" ");
    const t = tail.join(" ");
    return {
      committed: c,
      tail: t,
      full: c && t ? `${c} ${t}` : c || t,
    };
  }

  return {
    push(hypothesis) {
      const words = tokenize(hypothesis);
      // Cumulative hypotheses start from word 0: advance past the committed prefix, and if the engine
      // revised an earlier word instead of extending it, roll committed back rather than duplicating.
      let start = 0;
      while (
        start < committed.length &&
        start < words.length &&
        normWord(committed[start]) === normWord(words[start])
      ) {
        start += 1;
      }
      if (start < committed.length) {
        committed = committed.slice(0, start);
        const nextTail = words.slice(start);
        tail = nextTail;
        prevTail = nextTail;
        return snapshot();
      }
      const nextTail = words.slice(start);
      let agree = 0;
      while (
        agree < prevTail.length &&
        agree < nextTail.length &&
        normWord(prevTail[agree]) === normWord(nextTail[agree])
      ) {
        agree += 1;
      }
      if (agree > 0) {
        committed = committed.concat(nextTail.slice(0, agree));
        tail = nextTail.slice(agree);
        prevTail = tail;
      } else {
        tail = nextTail;
        prevTail = nextTail;
      }
      return snapshot();
    },
    finalize(finalText = "") {
      if (finalText) {
        const clean = String(finalText).trim();
        committed = [];
        prevTail = [];
        tail = [];
        return { committed: clean, tail: "", full: clean };
      }
      const out = snapshot();
      committed = [];
      prevTail = [];
      tail = [];
      return { committed: out.full, tail: "", full: out.full };
    },
    reset() {
      committed = [];
      prevTail = [];
      tail = [];
    },
    snapshot,
  };
}
