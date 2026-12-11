import { useState } from 'react';
import { useOutletContext } from 'react-router';
import { ArrowRight, Clock, PartyPopper, QrCode, Sparkles } from 'lucide-react';
import { useBalances } from '../../hooks/useGroups.js';
import { formatINR } from '../../lib/money.js';
import { otherBalanceLabel } from '../../lib/balances.js';
import { Button } from '../../components/ui/Button.jsx';
import { Avatar, Badge, Card } from '../../components/ui/display.jsx';
import { ErrorState, Spinner } from '../../components/ui/feedback.jsx';
import { SettleUpModal } from '../../components/settlements/SettleUpModal.jsx';
import { ConfirmPaymentButtons } from '../../components/settlements/PaymentStatus.jsx';
import { SettleMap } from '../../components/balances/SettleMap.jsx';

function SimplificationBanner({ stats }) {
  const {
    paymentsWithoutSimplification: before,
    paymentsWithSimplification: after,
    provablyMinimal,
  } = stats;
  if (after === 0 || (before <= after && !provablyMinimal)) return null;
  const proof = 'FairShare checks every way of splitting the group, not just a quick guess.';
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-brand-100 bg-gradient-to-r from-brand-50 to-white px-4 py-3.5 shadow-card">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 text-white shadow-sm">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      </span>
      <p className="text-sm text-brand-900">
        {before > after ? (
          <>
            Paying everyone back one by one would take <strong>{before} payments</strong>. FairShare
            settles the whole group in <strong>{after}</strong>
            {provablyMinimal ? <>, the fewest possible: {proof}</> : '.'}
          </>
        ) : (
          <>
            <strong>{after === 1 ? '1 payment' : `${after} payments`}</strong> is the fewest
            possible: {proof}
          </>
        )}
      </p>
    </div>
  );
}

/**
 * Payments recorded by the payer that the receiver hasn't confirmed yet. They don't count
 * towards balances, so they're listed here to stop anyone paying twice.
 */
function PendingPayments({ payments, groupId, currentUserId }) {
  const name = (person) => (person._id === currentUserId ? 'You' : person.name);
  return (
    <section aria-labelledby="pending-heading">
      <h2
        id="pending-heading"
        className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-amber-700"
      >
        <Clock className="h-4 w-4" aria-hidden="true" />
        Waiting for confirmation
      </h2>
      <Card className="border-amber-200">
        <ul className="divide-y divide-amber-100">
          {payments.map((payment) => {
            const iReceive = payment.to._id === currentUserId;
            return (
              <li
                key={payment._id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5"
              >
                <p className="min-w-0 flex-1 text-sm text-slate-800">
                  <span className="font-medium">{name(payment.from)}</span>{' '}
                  {payment.from._id === currentUserId ? 'say you paid' : 'says they paid'}{' '}
                  <span className="font-medium">{iReceive ? 'you' : payment.to.name}</span>{' '}
                  <span className="font-semibold tabular-nums">
                    {formatINR(payment.amountPaise)}
                  </span>
                  {!iReceive && (
                    <span className="block text-xs text-slate-500">
                      Counts once {name(payment.to)} confirms it.
                    </span>
                  )}
                </p>
                {iReceive && (
                  <ConfirmPaymentButtons
                    groupId={groupId}
                    settlement={payment}
                    payerName={payment.from.name}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

function SuggestedPayment({ payment, pendingPaise, currentUserId, payeeHasUpi, onSettle }) {
  const name = (person) => (person._id === currentUserId ? 'You' : person.name);
  const involvesMe = payment.from._id === currentUserId || payment.to._id === currentUserId;
  const iPay = payment.from._id === currentUserId;
  // Already paid and waiting for the receiver: don't invite a second payment.
  const fullyPending = pendingPaise >= payment.amountPaise;

  return (
    // Stacked on phones (who → whom, then amount + action) so names never get squeezed out.
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
        <Avatar name={payment.from.name} size="sm" />
        <span className="truncate font-medium text-slate-900">{name(payment.from)}</span>
        <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-label="pays" />
        <Avatar name={payment.to.name} size="sm" />
        <span className="truncate font-medium text-slate-900">{name(payment.to)}</span>
      </div>
      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <span className="text-right">
          <span className="block font-semibold tabular-nums text-slate-900">
            {formatINR(payment.amountPaise)}
          </span>
          {pendingPaise > 0 && !fullyPending && (
            <span className="block text-xs text-amber-700">
              {formatINR(pendingPaise)} awaiting confirmation
            </span>
          )}
        </span>
        {fullyPending && <Badge tone="amber">Awaiting confirmation</Badge>}
        {involvesMe && !fullyPending && (
          <Button
            size="sm"
            variant={iPay ? 'primary' : 'secondary'}
            onClick={() => onSettle(payment)}
          >
            {iPay && payeeHasUpi && <QrCode className="h-3.5 w-3.5" aria-hidden="true" />}
            {iPay ? (payeeHasUpi ? 'Pay via UPI' : 'Settle up') : 'Mark received'}
          </Button>
        )}
      </div>
    </li>
  );
}

function BalanceRow({ balance, maxAbs, currentUserId }) {
  const { user, netPaise } = balance;
  const width = maxAbs === 0 ? 0 : Math.max(4, (Math.abs(netPaise) / maxAbs) * 100);
  const tone = netPaise > 0 ? 'bg-owed' : 'bg-owes';
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <Avatar name={user.name} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="truncate font-medium text-slate-900">
            {user.name}
            {user._id === currentUserId && ' (you)'}
          </span>
          <span
            className={`shrink-0 tabular-nums ${
              netPaise > 0 ? 'text-owed' : netPaise < 0 ? 'text-owes' : 'text-slate-400'
            }`}
          >
            {otherBalanceLabel(netPaise)} {netPaise !== 0 && formatINR(Math.abs(netPaise))}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 rounded-full bg-slate-100" aria-hidden="true">
          {netPaise !== 0 && (
            <div className={`h-1.5 rounded-full ${tone}`} style={{ width: `${width}%` }} />
          )}
        </div>
      </div>
    </li>
  );
}

export default function BalancesTab() {
  const { group, members, currentUser } = useOutletContext();
  const balancesQuery = useBalances(group._id);
  const [settling, setSettling] = useState(null);

  if (balancesQuery.isPending) return <Spinner label="Calculating balances" />;
  if (balancesQuery.isError) {
    return <ErrorState error={balancesQuery.error} onRetry={balancesQuery.refetch} />;
  }

  const {
    balances,
    suggestedPayments,
    pairwiseDebts = [],
    pendingPayments = [],
    stats,
  } = balancesQuery.data;
  const maxAbs = Math.max(0, ...balances.map((b) => Math.abs(b.netPaise)));
  const pendingPaise = (payment) =>
    pendingPayments
      .filter((p) => p.from._id === payment.from._id && p.to._id === payment.to._id)
      .reduce((sum, p) => sum + p.amountPaise, 0);

  return (
    <div className="space-y-6">
      <SimplificationBanner stats={stats} />

      {pendingPayments.length > 0 && (
        <PendingPayments
          payments={pendingPayments}
          groupId={group._id}
          currentUserId={currentUser._id}
        />
      )}

      <section aria-labelledby="suggested-heading">
        <h2 id="suggested-heading" className="section-title mb-3">
          Suggested payments
        </h2>
        {suggestedPayments.length === 0 ? (
          <Card className="flex items-center gap-3 px-5 py-6">
            <PartyPopper className="h-6 w-6 text-brand-600" aria-hidden="true" />
            <p className="text-sm text-slate-600">Everyone is settled up. Nothing to pay.</p>
          </Card>
        ) : (
          <Card>
            <ul className="divide-y divide-slate-100">
              {suggestedPayments.map((payment) => (
                <SuggestedPayment
                  key={`${payment.from._id}-${payment.to._id}`}
                  payment={payment}
                  pendingPaise={pendingPaise(payment)}
                  currentUserId={currentUser._id}
                  payeeHasUpi={Boolean(members.find((m) => m._id === payment.to._id)?.upiId)}
                  onSettle={setSettling}
                />
              ))}
            </ul>
          </Card>
        )}
      </section>

      <SettleMap
        balances={balances}
        pairwiseDebts={pairwiseDebts}
        suggestedPayments={suggestedPayments}
        currentUserId={currentUser._id}
      />

      <section aria-labelledby="balances-heading">
        <h2 id="balances-heading" className="section-title mb-3">
          Balances
        </h2>
        <Card>
          <ul className="divide-y divide-slate-100">
            {balances.map((balance) => (
              <BalanceRow
                key={balance.user._id}
                balance={balance}
                maxAbs={maxAbs}
                currentUserId={currentUser._id}
              />
            ))}
          </ul>
        </Card>
      </section>

      {settling && (
        <SettleUpModal
          group={group}
          members={members}
          currentUser={currentUser}
          suggestion={settling}
          onClose={() => setSettling(null)}
        />
      )}
    </div>
  );
}
