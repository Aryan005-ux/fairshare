import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Copy, Smartphone } from 'lucide-react';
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
 */
export function SettleUpModal({ group, members, currentUser, suggestion, onClose }) {
  const recordSettlement = useRecordSettlement(group._id);
  const otherMember = members.find((m) => m._id !== currentUser._id);
  const {
    register,
    control,
    handleSubmit,
    setError,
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
  const canPayByUpi = from === currentUser._id && payee?.upiId && amountPaise > 0;
  const nameOf = (id) =>
    id === currentUser._id ? 'You' : (members.find((m) => m._id === id)?.name ?? '');

  async function onSubmit(values) {
    try {
      await recordSettlement.mutateAsync({
        from: values.from,
        to: values.to,
        amountPaise: rupeesToPaise(values.amount),
        note: values.note,
        date: values.date,
      });
      toast.success(`Recorded ${formatINR(rupeesToPaise(values.amount))} payment`);
      onClose();
    } catch (error) {
      showRequestError(error, setError, ['from', 'to', 'note', 'date']);
    }
  }

  async function copyUpiId() {
    await navigator.clipboard.writeText(payee.upiId);
    toast.success('UPI ID copied');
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
            Record payment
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
          <div className="rounded-lg border border-brand-100 bg-brand-50 p-3">
            <p className="flex items-center gap-2 text-sm font-medium text-brand-800">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Pay {payee.name} by UPI
            </p>
            <p className="mt-1 text-xs text-brand-700">
              On your phone, this opens your UPI app with {formatINR(amountPaise)} filled in. Record
              the payment here once it goes through.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href={buildUpiLink({
                  upiId: payee.upiId,
                  payeeName: payee.name,
                  amountPaise,
                  note: `FairShare: ${group.name}`,
                })}
                className={buttonClasses({ size: 'sm' })}
              >
                Open UPI app
              </a>
              <Button variant="secondary" size="sm" onClick={copyUpiId}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {payee.upiId}
              </Button>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
