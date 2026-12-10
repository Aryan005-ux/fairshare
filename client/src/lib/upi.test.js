import { describe, it, expect } from 'vitest';
import { buildUpiLink } from './upi.js';

describe('buildUpiLink', () => {
  it('builds a upi://pay link with the exact amount in rupees', () => {
    expect(
      buildUpiLink({ upiId: 'aryan@okhdfc', payeeName: 'Aryan Gupta', amountPaise: 47_550 }),
    ).toBe('upi://pay?pa=aryan%40okhdfc&pn=Aryan%20Gupta&am=475.50&cu=INR');
  });

  it('adds an encoded note when given', () => {
    const link = buildUpiLink({
      upiId: 'a@ybl',
      payeeName: 'A',
      amountPaise: 100,
      note: 'FairShare: Goa & back',
    });
    expect(link).toContain('am=1.00');
    expect(link).toContain('tn=FairShare%3A%20Goa%20%26%20back');
  });
});
