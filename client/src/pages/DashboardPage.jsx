import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRightLeft, BellRing, ChevronRight, Plus, Receipt, Users } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { useGroups } from '../hooks/useGroups.js';
import { useDashboardSummary } from '../hooks/useDashboard.js';
import { formatINR } from '../lib/money.js';
import { balanceLabel } from '../lib/balances.js';
import { formatRelativeTime } from '../lib/dates.js';
import { Button } from '../components/ui/Button.jsx';
import { BalanceAmount, Card } from '../components/ui/display.jsx';
import { EmptyState, ErrorState, Spinner } from '../components/ui/feedback.jsx';
import { CreateGroupModal } from '../components/groups/CreateGroupModal.jsx';
import { ConfirmPaymentButtons } from '../components/settlements/PaymentStatus.jsx';
import { UpiPrompt } from '../components/account/UpiPrompt.jsx';

/** Payments other members say they made to you, waiting for your yes or no. */
function PendingConfirmations({ items }) {
  return (
    <section aria-labelledby="confirm-heading">
      <Card className="border-amber-200 bg-amber-50/40">
        <h2
          id="confirm-heading"
          className="flex items-center gap-2 px-4 pt-4 text-sm font-semibold text-amber-900 sm:px-5"
        >
          <BellRing className="h-4 w-4" aria-hidden="true" />
          {items.length === 1
            ? '1 payment is waiting for your confirmation'
            : `${items.length} payments are waiting for your confirmation`}
        </h2>
        <ul className="divide-y divide-amber-100">
          {items.map((item) => (
            <li
              key={item._id}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5"
            >
              <div className="min-w-0 flex-1 text-sm">
                <p className="text-slate-800">
                  <span className="font-medium">{item.from.name}</span> says they paid you{' '}
                  <span className="font-semibold tabular-nums">{formatINR(item.amountPaise)}</span>
                </p>
                <p className="text-xs text-slate-500">
                  {item.group?.name}
                  {item.note && ` · ${item.note}`}
                </p>
              </div>
              <ConfirmPaymentButtons
                groupId={item.group._id}
                settlement={item}
                payerName={item.from.name}
              />
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

/** The dark hero panel: net position in big type, with what's owed each way beside it. */
function TotalsHero({ totals }) {
  const { youAreOwedPaise: owed, youOwePaise: owe, netPaise: net } = totals;
  const both = owed + owe;
  const headline =
    net > 0 ? 'You’re owed overall' : net < 0 ? 'You owe overall' : 'You’re all square';
  return (
    <div className="relative grid gap-6 sm:grid-cols-[1.4fr_1fr] sm:items-end">
      <div>
        <p className="text-sm font-medium text-brand-100/80">Net balance</p>
        <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
          {net < 0 && '−'}
          {formatINR(Math.abs(net))}
        </p>
        <p className="mt-1 text-sm text-brand-100/80">{headline}</p>
        {both > 0 && (
          <div
            className="mt-5 flex h-2 overflow-hidden rounded-full bg-white/10"
            aria-hidden="true"
          >
            <div className="bg-emerald-300" style={{ width: `${(owed / both) * 100}%` }} />
            <div className="bg-rose-300" style={{ width: `${(owe / both) * 100}%` }} />
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[
          ['You are owed', owed, 'text-emerald-200'],
          ['You owe', owe, 'text-rose-200'],
        ].map(([label, paise, tone]) => (
          <div
            key={label}
            className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur"
          >
            <p className="text-xs font-medium text-brand-100/80">{label}</p>
            <p
              className={`mt-1 text-lg font-semibold tabular-nums ${paise === 0 ? 'text-white' : tone}`}
            >
              {formatINR(paise)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

const GROUP_TINTS = [
  'from-teal-400 to-emerald-600',
  'from-sky-400 to-indigo-600',
  'from-amber-300 to-orange-500',
  'from-fuchsia-400 to-purple-600',
  'from-rose-400 to-red-500',
  'from-lime-300 to-green-600',
];

/** A colourful monogram for a group, the same colour every time for the same name. */
function GroupMonogram({ name }) {
  const hash = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return (
    <div
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-base font-bold text-white shadow-sm ${
        GROUP_TINTS[hash % GROUP_TINTS.length]
      }`}
      aria-hidden="true"
    >
      {name.trim()[0]?.toUpperCase() ?? '?'}
    </div>
  );
}

function GroupRow({ group }) {
  return (
    <li>
      <Link
        to={`/groups/${group._id}`}
        className="group/row flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-brand-50/40 sm:px-5"
      >
        <GroupMonogram name={group.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-slate-900">{group.name}</p>
          <p className="text-sm text-slate-500">
            {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
          </p>
        </div>
        <div
          className={`rounded-xl px-3 py-1.5 text-right ${
            group.myNetPaise > 0
              ? 'bg-emerald-50'
              : group.myNetPaise < 0
                ? 'bg-red-50'
                : 'bg-slate-50'
          }`}
        >
          <p className="text-[11px] text-slate-500">{balanceLabel(group.myNetPaise)}</p>
          {group.myNetPaise !== 0 && <BalanceAmount paise={group.myNetPaise} className="text-sm" />}
        </div>
        <ChevronRight
          className="h-4 w-4 text-slate-300 transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-brand-600"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

function ActivityItem({ item, currentUserId }) {
  const isExpense = item.type === 'expense';
  const name = (person) => (person._id === currentUserId ? 'You' : person.name);
  return (
    <li className="flex gap-3 py-3">
      <div
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
          isExpense ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-600'
        }`}
      >
        {isExpense ? (
          <Receipt className="h-4 w-4" aria-hidden="true" />
        ) : (
          <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
        )}
      </div>
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-slate-800">
          {isExpense ? (
            <>
              <span className="font-medium">{name(item.paidBy)}</span> paid{' '}
              {formatINR(item.amountPaise)} for{' '}
              <span className="font-medium">{item.description}</span>
            </>
          ) : (
            <>
              <span className="font-medium">{name(item.from)}</span>{' '}
              {item.status === 'confirmed' || !item.status ? 'paid' : 'recorded paying'}{' '}
              <span className="font-medium">{name(item.to).replace(/^You$/, 'you')}</span>{' '}
              {formatINR(item.amountPaise)}
              {item.status === 'pending' && (
                <span className="ml-1 text-xs text-amber-700">(awaiting confirmation)</span>
              )}
              {item.status === 'rejected' && (
                <span className="ml-1 text-xs text-red-700">(rejected)</span>
              )}
            </>
          )}
        </p>
        <p className="text-xs text-slate-500">
          {item.group?.name ?? 'Deleted group'} · {formatRelativeTime(item.createdAt)}
          {isExpense && item.myShare > 0 && ` · your share ${formatINR(item.myShare)}`}
        </p>
      </div>
    </li>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [creating, setCreating] = useState(false);
  const groups = useGroups();
  const summary = useDashboardSummary();

  return (
    <div className="space-y-8">
      <section aria-label="Totals" className="hero-panel p-6 sm:p-8">
        <div className="relative mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">Hi, {user.name.split(' ')[0]}</h1>
            <p className="mt-1 text-sm text-brand-100/80">
              Here’s where you stand across all your groups.
            </p>
          </div>
          <Button
            onClick={() => setCreating(true)}
            className="!bg-none bg-white !text-brand-800 shadow-lg shadow-black/10 hover:bg-brand-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New group
          </Button>
        </div>
        {summary.isError ? (
          <div className="relative rounded-2xl bg-white p-2">
            <ErrorState error={summary.error} onRetry={summary.refetch} />
          </div>
        ) : summary.isPending ? (
          <Spinner label="Loading totals" className="relative text-white" />
        ) : (
          <TotalsHero totals={summary.data.totals} />
        )}
      </section>

      <UpiPrompt />

      {summary.isSuccess && summary.data.pendingConfirmations?.length > 0 && (
        <PendingConfirmations items={summary.data.pendingConfirmations} />
      )}

      <div className="grid gap-8 lg:grid-cols-5">
        <section className="lg:col-span-3" aria-labelledby="groups-heading">
          <h2 id="groups-heading" className="section-title mb-3">
            Your groups
          </h2>
          {groups.isPending && <Spinner label="Loading groups" />}
          {groups.isError && <ErrorState error={groups.error} onRetry={groups.refetch} />}
          {groups.isSuccess &&
            (groups.data.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No groups yet"
                description="Create a group for a trip, your flat or any shared costs, then add friends by email."
                action={
                  <Button onClick={() => setCreating(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create your first group
                  </Button>
                }
              />
            ) : (
              <Card>
                <ul className="divide-y divide-slate-100">
                  {groups.data.map((group) => (
                    <GroupRow key={group._id} group={group} />
                  ))}
                </ul>
              </Card>
            ))}
        </section>

        <section className="lg:col-span-2" aria-labelledby="activity-heading">
          <h2 id="activity-heading" className="section-title mb-3">
            Recent activity
          </h2>
          <Card className="px-4 sm:px-5">
            {summary.isPending && <Spinner label="Loading activity" className="py-4" />}
            {summary.isSuccess &&
              (summary.data.recentActivity.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  Expenses and payments from your groups will show up here.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {summary.data.recentActivity.map((item) => (
                    <ActivityItem
                      key={`${item.type}-${item._id}`}
                      item={item}
                      currentUserId={user._id}
                    />
                  ))}
                </ul>
              ))}
          </Card>
        </section>
      </div>

      {/* Mounted only while open, so the form starts empty every time. */}
      {creating && <CreateGroupModal open onClose={() => setCreating(false)} />}
    </div>
  );
}
