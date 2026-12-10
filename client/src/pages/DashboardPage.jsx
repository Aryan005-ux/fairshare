import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRightLeft, ChevronRight, Plus, Receipt, Users } from 'lucide-react';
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

function SummaryCard({ label, paise, tone }) {
  // ₹0.00 in red or green would suggest money is owed when nothing is.
  const color =
    paise === 0
      ? 'text-slate-900'
      : { owed: 'text-owed', owes: 'text-owes', neutral: 'text-slate-900' }[tone];
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{formatINR(paise)}</p>
    </Card>
  );
}

function GroupRow({ group }) {
  return (
    <li>
      <Link
        to={`/groups/${group._id}`}
        className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-slate-50 sm:px-5"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Users className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-slate-900">{group.name}</p>
          <p className="text-sm text-slate-500">
            {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">{balanceLabel(group.myNetPaise)}</p>
          {group.myNetPaise !== 0 && <BalanceAmount paise={group.myNetPaise} className="text-sm" />}
        </div>
        <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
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
              <span className="font-medium">{name(item.from)}</span> paid{' '}
              <span className="font-medium">{name(item.to)}</span> {formatINR(item.amountPaise)}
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Hi, {user.name.split(' ')[0]}</h1>
          <p className="text-sm text-slate-500">Here’s where you stand across all your groups.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New group
        </Button>
      </div>

      {summary.isError ? (
        <ErrorState error={summary.error} onRetry={summary.refetch} />
      ) : (
        <section aria-label="Totals" className="grid gap-3 sm:grid-cols-3">
          {summary.isPending ? (
            <Card className="p-5 sm:col-span-3">
              <Spinner label="Loading totals" />
            </Card>
          ) : (
            <>
              <SummaryCard
                label="You are owed"
                paise={summary.data.totals.youAreOwedPaise}
                tone="owed"
              />
              <SummaryCard label="You owe" paise={summary.data.totals.youOwePaise} tone="owes" />
              <SummaryCard
                label="Net balance"
                paise={summary.data.totals.netPaise}
                tone={summary.data.totals.netPaise >= 0 ? 'neutral' : 'owes'}
              />
            </>
          )}
        </section>
      )}

      <div className="grid gap-8 lg:grid-cols-5">
        <section className="lg:col-span-3" aria-labelledby="groups-heading">
          <h2
            id="groups-heading"
            className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500"
          >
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
          <h2
            id="activity-heading"
            className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500"
          >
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
