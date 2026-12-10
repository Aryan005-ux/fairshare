/**
 * Expense dates are calendar dates ("2026-12-11"), stored by the server as UTC midnight.
 * Formatting them in UTC shows the same day for every user, whatever their time zone.
 */
const calendarDate = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatCalendarDate(isoString) {
  return calendarDate.format(new Date(isoString));
}

/** Today's date in the user's own time zone, as an <input type="date"> value. */
export function todayInputValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/** ISO timestamp → "YYYY-MM-DD" for an <input type="date">. */
export function toDateInputValue(isoString) {
  return new Date(isoString).toISOString().slice(0, 10);
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const UNITS = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** "2 hours ago", "yesterday", "just now". */
export function formatRelativeTime(isoString, now = Date.now()) {
  const seconds = Math.round((new Date(isoString).getTime() - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}
