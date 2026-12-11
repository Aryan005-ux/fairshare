import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import { Link } from 'react-router';
import { CircleCheck, Clock, Copy, QrCode, Smartphone } from 'lucide-react';
import { useRecordSettlement } from '../../hooks/useSettlements.js';
import { todayInputValue } from '../../lib/dates.js';
import { formatINR, paiseToRupeesInput, rupeesToPaise } from '../../lib/money.js';
import { buildUpiLink } from '../../lib/upi.js';
import { rupeeAmountField } from '../../lib/validation.js';
import { showRequestError } from '../../lib/formErrors.js';
import { Modal } from '../ui/Modal.jsx';
import { Input, Select } from '../ui/Field.jsx';
import { Button } from '../ui/Button.jsx';
import { buttonClasses } from '../ui/buttonStyles.js';

const settleSchema = z
  .object({
    from: z.string().min(1, 'Choose who paid'),
    to: z.string().min(1, 'Choose who received it'),
    amount: rupeeAmountField,
    note: z.string().trim().max(120, 'At most 120 characters'),
    date: z.string().min(1, 'Pick a date'),
  })
  .refine((values) => values.from !== values.to, {
    message: 'Payer and receiver must be different people',
    path: ['to'],
  });

/**
 * Records a payment made outside the app (UPI, cash, bank transfer).
 * Opened from a suggested payment (who and how much pre-filled) or blank from the Payments tab.
 *
 * If you're paying, it shows a UPI QR code (scan it with a phone, for when you're on a laptop)
 * and a link that opens a UPI app on a phone. A payment you record as the payer waits for the
 * receiver to confirm it; one you record as the receiver counts straight away.
 */
export function SettleUpModal({ group, members, currentUser, suggestion, onClose }) {
  const recordSettlement = useRecordSettlement(group._id);
  const otherMember = members.find((m) => m._id !== currentUser._id);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(settleSchema),
    defaultValues: {
      from: suggestion?.from._id ?? currentUser._id,
      to: suggestion?.to._id ?? otherMember?._id ?? '',
      amount: suggestion ? paiseToRupeesInput(suggestion.amountPaise) : '',
      note: '',
      date: todayInputValue(),
    },
  });
  const [from, to, amount] = useWatch({ control, name: ['from', 'to', 'amount'] });

  const payee = members.find((m) => m._id === to);
  const amountPaise = rupeesToPaise(amount);
  const involvesMe = from === currentUser._id || to === currentUser._id;
  const iPay = from === currentUser._id;
  const showUpi = iPay && payee && amountPaise > 0;
  const canPayByUpi = showUpi && Boolean(payee.upiId);
  const nameOf = (id) =>
    id === currentUser._id ? 'You' : (members.find((m) => m._id === id)?.name ?? '');
  const iReceive = to === currentUser._id;
  const upiLink = canPayByUpi
    ? buildUpiLink({
        upiId: payee.upiId,
        payeeName: payee.name,
        amountPaise,
        note: `FairShare: ${group.name}`,
      })
    : null;

  async function onSubmit(values) {
    try {
      const { settlement } = await recordSettlement.mutateAsync({
        from: values.from,
        to: values.to,
        amountPaise: rupeesToPaise(values.amount),
        note: values.note,
        date: values.date,
      });
      const amountText = formatINR(settlement.amountPaise);
      toast.success(
        settlement.status === 'pending'
          ? `${amountText} sent to ${settlement.to.name} to confirm`
          : `Recorded ${amountText} payment`,
      );
      onClose();
    } catch (error) {
      showRequestError(error, setError, ['from', 'to', 'note', 'date']);
    }
  }

  async function copyUpiId() {
    await navigator.clipboard.writeText(payee.upiId);
    toast.success('UPI ID copied');
  }

  // Paying through the UPI app: note it, so the payment history says how it was paid.
  function markPaidByUpi() {
    if (!getValues('note').trim()) setValue('note', 'UPI');
  }

  async function copyUpiReminder() {
    const firstName = payee.name.split(' ')[0];
    await navigator.clipboard.writeText(
      `Hi ${firstName}, please add your UPI ID in FairShare (Profile → UPI ID) so I can pay you ` +
        `${formatINR(amountPaise)} for ${group.name} by UPI: ${window.location.origin}/profile`,
    );
    toast.success(`Message for ${firstName} copied`);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={suggestion ? `${nameOf(from)} → ${nameOf(to)}` : 'Record a payment'}
      description="Record money paid back outside FairShare."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="settle-form" loading={isSubmitting} disabled={!involvesMe}>
            {iReceive ? 'Confirm received' : 'Record payment'}
          </Button>
        </>
      }
    >
      <form id="settle-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {!suggestion && (
          <div className="grid grid-cols-2 gap-3">
            <Select label="Paid by" error={errors.from?.message} {...register('from')}>
              {members.map((m) => (
                <option key={m._id} value={m._id}>
                  {m._id === currentUser._id ? 'You' : m.name}
                </option>
              ))}
            </Select>
            <Select label="Paid to" error={errors.to?.message} {...register('to')}>
              {members.map((m) => (
                <option key={m._id} value={m._id}>
                  {m._id === currentUser._id ? 'You' : m.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Amount (₹)"
            inputMode="decimal"
            data-autofocus
            error={errors.amount?.message}
            {...register('amount')}
          />
          <Input label="Date" type="date" error={errors.date?.message} {...register('date')} />
        </div>
        <Input
          label="Note (optional)"
          placeholder="GPay, cash…"
          error={errors.note?.message}
          {...register('note')}
        />

        {!involvesMe && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            You can only record payments that you made or received.
          </p>
        )}

        {canPayByUpi && (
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
                  <strong>On a laptop:</strong> scan this with GPay, PhonePe, Paytm or any UPI app.
                  The amount and payee are filled in for you.
                </p>
                <p>
                  <strong>On this phone:</strong> open your UPI app directly.
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={upiLink}
                    onClick={markPaidByUpi}
                    className={buttonClasses({ size: 'sm' })}
                  >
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
        )}

        {showUpi && !canPayByUpi && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-semibold">
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Pay via UPI
            </p>
            <p className="mt-1 text-xs">
              {payee.name} hasn&apos;t added a UPI ID to FairShare yet, so there&apos;s no QR code
              to scan. Ask them to add it in their Profile, or pay them by UPI to their phone number
              and record it here.
            </p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={copyUpiReminder}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy a message asking for their UPI ID
            </Button>
          </div>
        )}

        {iReceive && !currentUser.upiId && (
          <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-900">
            Want friends to pay you by scanning a QR code?{' '}
            <Link to="/profile" className="font-semibold underline" onClick={onClose}>
              Add your UPI ID
            </Link>
            .
          </p>
        )}

        {involvesMe && amountPaise > 0 && (
          <p className="flex items-start gap-2 text-xs text-slate-500">
            {iReceive ? (
              <>
                <CircleCheck className="mt-px h-4 w-4 shrink-0 text-owed" aria-hidden="true" />
                You&apos;re confirming you received this, so balances update straight away.
              </>
            ) : (
              <>
                <Clock className="mt-px h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                After you pay, record it here. {nameOf(to)} will be asked to confirm before balances
                change.
              </>
            )}
          </p>
        )}
      </form>
    </Modal>
  );
}
