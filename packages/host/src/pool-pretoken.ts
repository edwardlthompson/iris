/**
 * How many stalled model calls in a row (no first token before the timeout) one pool run retries before it gives up.
 * One retry per whole run was too little: a long run that stalled twice, minutes apart, ended with a timeout error
 * and lost its final report. The count starts again from zero after any call that answers.
 */
export const PRE_TOKEN_RETRY_LIMIT = 3;

export function canRetryPreToken(retriesInARow: number): boolean {
  return retriesInARow < PRE_TOKEN_RETRY_LIMIT;
}

export function preTokenRetryNote(model: string, attempt: number): string {
  return `${model} stalled before first token; retrying (${attempt} of ${PRE_TOKEN_RETRY_LIMIT}).`;
}
