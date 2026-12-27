/**
 * The co-author line on every commit Iris makes. Git reads a trailer from the last paragraph of a message, so the line
 * goes there: into an existing trailer block when there is one, otherwise after a blank line. It is written once.
 *
 * The identity is a placeholder address (no Iris address is on file yet). Change IRIS_CO_AUTHOR_EMAIL here to change
 * the line on every future commit.
 */
export const IRIS_CO_AUTHOR_NAME = "Iris";
export const IRIS_CO_AUTHOR_EMAIL = "noreply@iris.local";
export const IRIS_TRAILER = `Co-Authored-By: ${IRIS_CO_AUTHOR_NAME} <${IRIS_CO_AUTHOR_EMAIL}>`;

/** A `Key: value` line, which git reads as a trailer. */
const TRAILER_LINE = /^[A-Za-z][A-Za-z-]*: .+$/;

/** Whether the message already carries the Iris co-author line, whatever its case or line endings. */
export function hasIrisTrailer(message: string): boolean {
  const want = IRIS_TRAILER.toLowerCase();
  return message.split(/\r?\n/).some((line) => line.trim().toLowerCase() === want);
}

/** The message with the Iris co-author line added once, at the end. */
export function withIrisTrailer(message: string): string {
  const body = message.replace(/\s+$/, "").replace(/\r\n/g, "\n");
  if (body === "") return IRIS_TRAILER;
  if (hasIrisTrailer(body)) return body;
  const paragraphs = body.split(/\n\n+/);
  const last = paragraphs[paragraphs.length - 1] ?? "";
  const lastIsTrailerBlock =
    paragraphs.length > 1 && last.split("\n").every((line) => TRAILER_LINE.test(line));
  return lastIsTrailerBlock ? `${body}\n${IRIS_TRAILER}` : `${body}\n\n${IRIS_TRAILER}`;
}
