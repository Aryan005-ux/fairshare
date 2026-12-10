import { describe, it, expect } from 'vitest';
import { parseCalendarDate, utcToday } from '../../src/utils/dates.js';

describe('parseCalendarDate', () => {
  it('turns a YYYY-MM-DD day into midnight UTC', () => {
    expect(parseCalendarDate('2026-12-11').toISOString()).toBe('2026-12-11T00:00:00.000Z');
  });

  it('accepts 29 February only in leap years', () => {
    expect(parseCalendarDate('2028-02-29')).not.toBeNull();
    expect(parseCalendarDate('2026-02-29')).toBeNull();
  });

  it.each(['2026-02-30', '2026-13-01', '2026-12-11T10:00:00Z', '11/12/2026', '', 20261211])(
    'rejects %j',
    (value) => {
      expect(parseCalendarDate(value)).toBeNull();
    },
  );
});

describe('utcToday', () => {
  it("returns the UTC calendar day at midnight, whatever the server's time zone", () => {
    // 02:30 on 11 Dec in India is still 10 Dec in UTC.
    expect(utcToday(new Date('2026-12-10T21:00:00Z')).toISOString()).toBe(
      '2026-12-10T00:00:00.000Z',
    );
  });
});
