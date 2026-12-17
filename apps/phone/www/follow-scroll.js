/**
 * Keeps a reader's place in a scrolling feed. New text moves the reader only when they were already at the end,
 * so someone who scrolled up to read is not pulled down by an update. Pure, so the rule can be tested in node.
 */

/** How far above the end (in px) a reader can be and still count as following the feed. */
export const FOLLOW_SLACK_PX = 80;

/** True when the reader is close enough to the end that new text should keep them there. */
export function isFollowing(feed, slack = FOLLOW_SLACK_PX) {
  return feed.scrollHeight - feed.scrollTop - feed.clientHeight < slack;
}

/**
 * Runs `paint` (which may add a lot of text), then moves the reader to the new end only if they were following.
 * Returns whether they were following before the paint.
 */
export function paintKeepingPlace(feed, paint) {
  const following = isFollowing(feed);
  const forceEnd = paint() === true;
  if (following || forceEnd) {
    feed.scrollTop = feed.scrollHeight;
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        feed.scrollTop = feed.scrollHeight;
        if (forceEnd && typeof setTimeout === "function") {
          setTimeout(() => {
            feed.scrollTop = feed.scrollHeight;
          }, 0);
        }
      });
    }
  }
  return following;
}
