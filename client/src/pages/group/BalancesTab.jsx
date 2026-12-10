import { useState } from 'react';
import { useOutletContext } from 'react-router';
import { ArrowRight, PartyPopper, Sparkles } from 'lucide-react';
import { useBalances } from '../../hooks/useGroups.js';
import { formatINR } from '../../lib/money.js';
import { otherBalanceLabel } from '../../lib/balances.js';
import { Button } from '../../components/ui/Button.jsx';
import { Avatar, Card } from '../../components/ui/display.jsx';
import { ErrorState, Spinner } from '../../components/ui/feedback.jsx';
import { SettleUpModal } from '../../components/settlements/SettleUpModal.jsx';

function SimplificationBanner({ stats }) {
  const { paymentsWithoutSimplification: before, paymentsWithSimplification: after } = stats;
  if (before <= after) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-brand-100 bg-brand-50 px-4 py-3">
      <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" aria-hidden="true" />
      <p className="text-sm text-brand-900">
        Paying everyone back one by one would take <strong>{before} payments</strong>. FairShare
        settles the whole group in <strong>{after}</strong>.
      </p>
    </div>
  );
}

function SuggestedPayment({ payment, currentUserId, onSettle }) {
  const name = (person) => (person._id === currentUserId ? 'You' : person.name);
  const involvesMe = payment.from._id === currentUserId || payment.to._id === currentUserId;
  const iPay = payment.from._id === currentUserId;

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
        <span className="font-semibold tabular-nums text-slate-900">
          {formatINR(payment.amountPaise)}
        </span>
        {involvesMe && (
          <Button
            size="sm"
            variant={iPay ? 'primary' : 'secondary'}
            onClick={() => onSettle(payment)}
          >
            {iPay ? 'Settle up' : 'Mark received'}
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

  const { balances, suggestedPayments, stats } = balancesQuery.data;
  const maxAbs = Math.max(0, ...balances.map((b) => Math.abs(b.netPaise)));

  return (
    <div className="space-y-6">
      <SimplificationBanner stats={stats} />

      <section aria-labelledby="suggested-heading">
        <h2
          id="suggested-heading"
          className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500"
        >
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
                  currentUserId={currentUser._id}
                  onSettle={setSettling}
                />
              ))}
            </ul>
          </Card>
        )}
      </section>

      <section aria-labelledby="balances-heading">
        <h2
          id="balances-heading"
          className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500"
        >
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
