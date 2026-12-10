/**
 * Money is integer paise everywhere in the app. These helpers are the only place
 * where rupee strings typed by the user are converted, and they never use floats
 * for the conversion: "19.99" → 1999 is done digit by digit.
 */

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 123456 → "₹1,234.56" (Indian digit grouping). Display only. */
export function formatINR(paise) {
  return inrFormatter.format(paise / 100);
}

const TWO_DECIMALS = /^(\d{1,9})(?:\.(\d{0,2}))?$/;

/**
 * Parses a non-negative number with at most two decimals into hundredths.
 * "12" → 1200, "12.5" → 1250, "1,200.05" → 120005. Returns null for anything else.
 */
export function parseHundredths(input) {
  const match = TWO_DECIMALS.exec(
    String(input ?? '')
      .trim()
      .replaceAll(',', ''),
  );
  if (!match) return null;
  const [, whole, fraction = ''] = match;
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/** Rupee string → paise. Returns null if invalid. */
export const rupeesToPaise = parseHundredths;

/** Percent string → basis points ("33.33" → 3333). Returns null if invalid. */
export const percentToBasisPoints = parseHundredths;

/** 123450 → "1234.50", for pre-filling an input. */
export function paiseToRupeesInput(paise) {
  const whole = Math.floor(paise / 100);
  const fraction = String(paise % 100).padStart(2, '0');
  return `${whole}.${fraction}`;
}

/** 3333 → "33.33", trailing zeros dropped (5000 → "50"). */
export function basisPointsToPercentInput(basisPoints) {
  return String(basisPoints / 100);
}
