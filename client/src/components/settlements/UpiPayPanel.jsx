import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, QrCode, Smartphone } from 'lucide-react';
import { formatINR } from '../../lib/money.js';
import { buildUpiLink } from '../../lib/upi.js';
import { Button } from '../ui/Button.jsx';
import { buttonClasses } from '../ui/buttonStyles.js';

/**
 * "Pay via UPI" for the person paying, inside the settle-up form.
 *
 * If the payee has a UPI ID: a QR code (scan it with a phone, for when you're on a laptop), a
 * link that opens a UPI app on a phone, and a button that copies their UPI ID. If they don't:
 * an explanation and a button that copies a message asking them to add one.
 *
 * Split out of SettleUpModal after a Code0 review (docs/CODE0_LOG.md, Activity 4).
 *
 * @param {{ name: string, upiId?: string }} payee
 * @param {number} amountPaise   above zero
 * @param {string} groupName     goes in the UPI note and the reminder message
 * @param {() => void} onOpenUpiApp  called when "Open UPI app" is clicked
 */
export function UpiPayPanel({ payee, amountPaise, groupName, onOpenUpiApp }) {
  if (!payee.upiId) {
    return <NoUpiIdPanel payee={payee} amountPaise={amountPaise} groupName={groupName} />;
  }

  const upiLink = buildUpiLink({
    upiId: payee.upiId,
    payeeName: payee.name,
    amountPaise,
    note: `FairShare: ${groupName}`,
  });

  async function copyUpiId() {
    await navigator.clipboard.writeText(payee.upiId);
    toast.success('UPI ID copied');
  }

  return (
    <div className="rounded-xl border border-brand-100 bg-brand-50 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-brand-900">
        <QrCode className="h-4 w-4" aria-hidden="true" />
        Pay via UPI: {formatINR(amountPaise)} to {payee.name}
      </p>
      <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-brand-100">
          <QRCodeSVG
            value={upiLink}
            size={148}
            level="M"
            title={`UPI QR code to pay ${payee.name} ${formatINR(amountPaise)}`}
            data-testid="upi-qr"
          />
        </div>
        <div className="space-y-3 text-xs text-brand-800">
          <p>
            <strong>On a laptop:</strong> scan this with GPay, PhonePe, Paytm or any UPI app. The
            amount and payee are filled in for you.
          </p>
          <p>
            <strong>On this phone:</strong> open your UPI app directly.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href={upiLink} onClick={onOpenUpiApp} className={buttonClasses({ size: 'sm' })}>
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              Open UPI app
            </a>
            <Button variant="secondary" size="sm" onClick={copyUpiId}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {payee.upiId}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function NoUpiIdPanel({ payee, amountPaise, groupName }) {
  async function copyUpiReminder() {
    const firstName = payee.name.split(' ')[0];
    await navigator.clipboard.writeText(
      `Hi ${firstName}, please add your UPI ID in FairShare (Profile → UPI ID) so I can pay you ` +
        `${formatINR(amountPaise)} for ${groupName} by UPI: ${window.location.origin}/profile`,
    );
    toast.success(`Message for ${firstName} copied`);
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="flex items-center gap-2 font-semibold">
        <QrCode className="h-4 w-4" aria-hidden="true" />
        Pay via UPI
      </p>
      <p className="mt-1 text-xs">
        {payee.name} hasn&apos;t added a UPI ID to FairShare yet, so there&apos;s no QR code to
        scan. Ask them to add it in their Profile, or pay them by UPI to their phone number and
        record it here.
      </p>
      <Button variant="secondary" size="sm" className="mt-3" onClick={copyUpiReminder}>
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        Copy a message asking for their UPI ID
      </Button>
    </div>
  );
}
