import { describe, it, expect } from 'vitest';
import {
  basisPointsToPercentInput,
  formatINR,
  paiseToRupeesInput,
  parseHundredths,
  rupeesToPaise,
} from './money.js';

describe('rupeesToPaise', () => {
  it.each([
    ['12', 1200],
    ['12.5', 1250],
    ['12.05', 1205],
    ['0.01', 1],
    ['1,234.56', 123456],
    ['  99.9 ', 9990],
    ['19.99', 1999], // 19.99 * 100 = 1998.9999999999998 with floats
  ])('parses "%s" as %i paise', (input, expected) => {
    expect(rupeesToPaise(input)).toBe(expected);
  });

  it.each(['', 'abc', '12.345', '-5', '1e3', '.5', '12..5', null, undefined])(
    'rejects %j',
    (input) => {
      expect(rupeesToPaise(input)).toBeNull();
    },
  );
});

describe('parseHundredths for percentages', () => {
  it('converts percentages to basis points', () => {
    expect(parseHundredths('33.33')).toBe(3333);
    expect(parseHundredths('100')).toBe(10_000);
  });
});

describe('formatting', () => {
  it('formats paise as rupees with Indian digit grouping', () => {
    expect(formatINR(12_345_678)).toBe('₹1,23,456.78');
    expect(formatINR(5)).toBe('₹0.05');
  });

  it('round-trips paise through the input format', () => {
    expect(paiseToRupeesInput(123_450)).toBe('1234.50');
    expect(paiseToRupeesInput(7)).toBe('0.07');
    expect(rupeesToPaise(paiseToRupeesInput(98_765))).toBe(98_765);
  });

  it('shows basis points as a plain percentage', () => {
    expect(basisPointsToPercentInput(5000)).toBe('50');
    expect(basisPointsToPercentInput(3333)).toBe('33.33');
  });
});
