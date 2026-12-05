/**
 * Body of a turn-finished notice. The reply text never goes into the notice:
 * the lock screen shows only "<model> replied" (standing rule, lockscreen-private).
 */
export function turnNoticeBody(msg = {}, destLabel = "Iris") {
  return `${msg.model || destLabel} replied`;
}

/** Body of an image-ready notice. Always the same words, in every content mode: no prompt, no engine, no thumbnail. */
export function imageNoticeBody() {
  return "Image ready";
}
