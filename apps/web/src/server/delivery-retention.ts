const DEFAULT_DAYS = 90;
const MIN_DAYS = 30;
const MAX_DAYS = 730;

/**
 * How many days to keep the history of a delivery channel (webhooks, Slack),
 * from its environment variable: 90 unless set, always between 30 and 730.
 */
export function deliveryRetentionDays(configured: string | undefined): number {
  const days = configured?.trim() ? Number(configured) : DEFAULT_DAYS;
  if (!Number.isFinite(days)) return DEFAULT_DAYS;
  return Math.max(MIN_DAYS, Math.min(MAX_DAYS, Math.floor(days)));
}
