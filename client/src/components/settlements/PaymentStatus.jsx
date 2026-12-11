import { useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Clock, X } from 'lucide-react';
import { useRespondToSettlement } from '../../hooks/useSettlements.js';
import { formatINR } from '../../lib/money.js';
import { Badge } from '../ui/display.jsx';
import { Button } from '../ui/Button.jsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.jsx';

export function PaymentStatusBadge({ status }) {
  if (status === 'pending') {
    return (
      <Badge tone="amber">
        <Clock className="mr-1 h-3 w-3" aria-hidden="true" />
        Awaiting confirmation
      </Badge>
    );
  }
  if (status === 'rejected') {
    return (
      <Badge tone="red">
        <X className="mr-1 h-3 w-3" aria-hidden="true" />
        Rejected
      </Badge>
    );
  }
  return (
    <Badge tone="green">
      <Check className="mr-1 h-3 w-3" aria-hidden="true" />
      Confirmed
    </Badge>
  );
}

/**
 * Confirm / Reject for the person a pending payment was made to. Rejecting can't be undone,
 * so it asks first.
 */
export function ConfirmPaymentButtons({ groupId, settlement, payerName }) {
  const respond = useRespondToSettlement();
  const [askingToReject, setAskingToReject] = useState(false);
  const amount = formatINR(settlement.amountPaise);

  async function answer(status) {
    try {
      await respond.mutateAsync({ groupId, settlementId: settlement._id, status });
      toast.success(
        status === 'confirmed'
          ? `Confirmed: ${payerName} paid you ${amount}`
          : `Rejected ${payerName}'s ${amount} payment`,
      );
    } catch (error) {
      toast.error(error.message);
    } finally {
      setAskingToReject(false);
    }
  }

  const busyWith = respond.isPending ? respond.variables?.status : null;
  return (
    <div className="flex shrink-0 gap-2">
      <Button
        size="sm"
        onClick={() => answer('confirmed')}
        loading={busyWith === 'confirmed'}
        disabled={respond.isPending}
        aria-label={`Confirm ${payerName}'s ${amount} payment`}
      >
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        Confirm
      </Button>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setAskingToReject(true)}
        disabled={respond.isPending}
        aria-label={`Reject ${payerName}'s ${amount} payment`}
      >
        Reject
      </Button>
      <ConfirmDialog
        open={askingToReject}
        onClose={() => setAskingToReject(false)}
        onConfirm={() => answer('rejected')}
        loading={busyWith === 'rejected'}
        title={`Reject ${payerName}'s payment?`}
        confirmLabel="Reject payment"
        message={`Only reject it if you never received ${amount}. Balances stay as they are, and ${payerName} will see it was rejected.`}
      />
    </div>
  );
}
