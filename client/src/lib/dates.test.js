import { describe, it, expect } from 'vitest';
import { formatCalendarDate, formatRelativeTime, toDateInputValue } from './dates.js';

describe('dates', () => {
  it('formats a stored calendar date without shifting the day', () => {
    expect(formatCalendarDate('2026-12-11T00:00:00.000Z')).toBe('11 Dec 2026');
  });

  it('converts an ISO timestamp to a date input value', () => {
    expect(toDateInputValue('2026-12-01T00:00:00.000Z')).toBe('2026-12-01');
  });

  it('formats relative times', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    expect(formatRelativeTime('2026-12-11T11:59:30Z', now)).toBe('just now');
    expect(formatRelativeTime('2026-12-11T10:00:00Z', now)).toBe('2 hours ago');
    expect(formatRelativeTime('2026-12-10T12:00:00Z', now)).toBe('yesterday');
  });
});
