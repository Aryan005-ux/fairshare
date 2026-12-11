import { useCallback, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useParams } from 'react-router';
import { ArrowLeft, ArrowRightLeft, Plus, Receipt, Scale, Users } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.js';
import { useBalances, useGroup } from '../../hooks/useGroups.js';
import { formatINR } from '../../lib/money.js';
import { Button } from '../ui/Button.jsx';
import { Avatar } from '../ui/display.jsx';
import { ErrorState, PageSpinner } from '../ui/feedback.jsx';
import { ExpenseFormModal } from '../expenses/ExpenseFormModal.jsx';

const TABS = [
  { to: '', label: 'Expenses', end: true, icon: Receipt },
  { to: 'balances', label: 'Balances', icon: Scale },
  { to: 'settlements', label: 'Payments', icon: ArrowRightLeft },
  { to: 'members', label: 'Members', icon: Users },
];

/** "You're owed ₹2,000.00" in the group header, from the (cached) balances query. */
function MyPosition({ groupId, userId }) {
  const { data } = useBalances(groupId);
  const mine = data?.balances.find((b) => b.user._id === userId)?.netPaise;
  if (mine === undefined) return null;
  const [label, tone] =
    mine > 0
      ? ['You’re owed', 'text-emerald-200']
      : mine < 0
        ? ['You owe', 'text-rose-200']
        : ['You’re settled up', 'text-white'];
  return (
    <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur">
      <p className="text-xs font-medium text-brand-100/80">Your position</p>
      <p className={`text-lg font-semibold tabular-nums ${tone}`}>
        {label}
        {mine !== 0 && ` ${formatINR(Math.abs(mine))}`}
      </p>
    </div>
  );
}

/**
 * Loads the group once and shares it with the tab pages through the outlet context.
 * The expense form lives here so both the header button and the list's Edit button can open it.
 */
export function GroupLayout() {
  const { groupId } = useParams();
  const { user } = useAuth();
  const { data: group, isPending, isError, error, refetch } = useGroup(groupId);
  const [expenseForm, setExpenseForm] = useState(null); // null | { expense?: object }

  const openExpenseForm = useCallback((expense) => setExpenseForm({ expense }), []);
  const closeExpenseForm = useCallback(() => setExpenseForm(null), []);

  const context = useMemo(() => {
    if (!group) return null;
    const isOwner = group.myRole === 'owner';
    const members = group.members.map((m) => ({ ...m.user, role: m.role }));
    return { group, members, isOwner, currentUser: user, openExpenseForm };
  }, [group, user, openExpenseForm]);

  if (isPending) return <PageSpinner label="Loading group" />;
  if (isError) {
    const notAllowed = error.status === 403 || error.status === 404 || error.status === 400;
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState
          title={notAllowed ? 'Group unavailable' : "Couldn't load this group"}
          error={error}
          onRetry={notAllowed ? undefined : refetch}
        />
      </div>
    );
  }

  return (
    <div>
      <BackLink />
      <header className="hero-panel mt-3 p-6 sm:p-7">
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold sm:text-3xl">{group.name}</h1>
            {group.description && (
              <p className="mt-1 text-sm text-brand-100/80">{group.description}</p>
            )}
          </div>
          <Button
            onClick={() => openExpenseForm()}
            className="!bg-none bg-white !text-brand-800 shadow-lg shadow-black/10 hover:bg-brand-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add expense
          </Button>
        </div>
        <div className="relative mt-6 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex -space-x-1.5" aria-label={`${group.members.length} members`}>
              {context.members.slice(0, 6).map((member) => (
                <span
                  key={member._id}
                  className="rounded-full ring-2 ring-brand-900"
                  title={member.name}
                >
                  <Avatar name={member.name} size="sm" />
                </span>
              ))}
              {group.members.length > 6 && (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-xs font-medium text-white ring-2 ring-brand-900">
                  +{group.members.length - 6}
                </span>
              )}
            </div>
            <span className="text-sm text-brand-100/80">
              {group.members.length} {group.members.length === 1 ? 'member' : 'members'}
            </span>
          </div>
          <MyPosition groupId={group._id} userId={user._id} />
        </div>
      </header>

      <nav
        className="mt-5 flex gap-1 overflow-x-auto rounded-2xl bg-white/80 p-1 shadow-card ring-1 ring-slate-200/80 backdrop-blur [scrollbar-width:none]"
        aria-label="Group sections"
      >
        {TABS.map((tab) => (
          <NavLink
            key={tab.label}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-1.5 py-2 text-xs font-semibold transition-all min-[400px]:px-2 min-[400px]:text-[13px] sm:px-3 sm:text-sm ${
                isActive
                  ? 'bg-brand-600 text-white shadow-sm shadow-brand-700/30'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
              }`
            }
          >
            <tab.icon className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            {tab.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-6">
        <Outlet context={context} />
      </div>

      {expenseForm && (
        <ExpenseFormModal
          key={expenseForm.expense?._id ?? 'new'}
          group={group}
          members={context.members}
          currentUser={user}
          expense={expenseForm.expense}
          onClose={closeExpenseForm}
        />
      )}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      All groups
    </Link>
  );
}
