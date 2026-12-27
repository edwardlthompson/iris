/**
 * Delivers a host voice reply to each consumer that lists the engines. The Voices sheet and the Audio tab both show
 * them, so `voice_engines_result` goes to both. boot.js runs host messages through one if / else chain and the first
 * branch that takes a message ends it, so this one call is where the reply is handed on.
 *
 * @param {{ type?: string } | null} msg a host message
 * @param {{ voices: { handle: (msg: object) => boolean }, audio: { onMessage: (msg: object) => void } | null }} consumers
 * @returns {boolean} true when the message was an engine list reply and was delivered
 */
export function deliverVoiceReply(msg, { voices, audio }) {
  if (msg?.type !== "voice_engines_result") return false;
  voices.handle(msg);
  audio?.onMessage(msg);
  return true;
}
