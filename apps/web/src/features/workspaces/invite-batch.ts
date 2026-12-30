/** Invitations sent in one request. Each one waits for its email to leave, so a long list goes in parts. */
export const INVITE_BATCH = 20;

/** A list cut into the parts it is sent in. */
export function inBatches<T>(items: readonly T[]): T[][] {
  const batches: T[][] = [];
  for (let at = 0; at < items.length; at += INVITE_BATCH) {
    batches.push(items.slice(at, at + INVITE_BATCH));
  }
  return batches;
}
