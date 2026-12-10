import { paiseToRupeesInput } from './money.js';

/**
 * Builds a UPI deep link (NPCI "upi://pay" format). On a phone, opening it launches
 * GPay / PhonePe / Paytm with the payee and exact amount already filled in.
 *
 * pa = payee UPI ID, pn = payee name, am = amount in rupees, cu = currency, tn = note
 */
export function buildUpiLink({ upiId, payeeName, amountPaise, note }) {
  const params = [
    ['pa', upiId],
    ['pn', payeeName],
    ['am', paiseToRupeesInput(amountPaise)],
    ['cu', 'INR'],
  ];
  if (note) params.push(['tn', note]);

  // encodeURIComponent (not URLSearchParams) so spaces become %20; some UPI apps reject '+'.
  const query = params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `upi://pay?${query}`;
}
