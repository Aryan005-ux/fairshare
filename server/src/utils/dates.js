/**
 * Expense and payment dates are calendar days ("it happened on 11 Dec"), not instants.
 * They are stored as midnight UTC so a reader in any time zone sees the same day.
 */

/** Today's calendar day in UTC, as midnight UTC. Used when a client sends no date. */
export function utcToday(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** "2026-12-11" → Date at 2026-12-11T00:00:00Z, or null for malformed or impossible days. */
export function parseCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  // Date rolls 2026-02-30 over to 2 March; a round trip catches days that don't exist.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
}
