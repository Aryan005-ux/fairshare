import { useCallback, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useParams } from 'react-router';
import { ArrowLeft, Plus } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.js';
import { useGroup } from '../../hooks/useGroups.js';
import { Button } from '../ui/Button.jsx';
import { Avatar } from '../ui/display.jsx';
import { ErrorState, PageSpinner } from '../ui/feedback.jsx';
import { ExpenseFormModal } from '../expenses/ExpenseFormModal.jsx';

const TABS = [
  { to: '', label: 'Expenses', end: true },
  { to: 'balances', label: 'Balances' },
  { to: 'settlements', label: 'Payments' },
  { to: 'members', label: 'Members' },
];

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
      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold text-slate-900">{group.name}</h1>
          {group.description && (
            <p className="mt-0.5 text-sm text-slate-500">{group.description}</p>
          )}
          <div className="mt-3 flex -space-x-1" aria-label={`${group.members.length} members`}>
            {context.members.slice(0, 6).map((member) => (
              <span
                key={member._id}
                className="rounded-full ring-2 ring-slate-50"
                title={member.name}
              >
                <Avatar name={member.name} size="sm" />
              </span>
            ))}
            {group.members.length > 6 && (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-xs font-medium text-slate-600 ring-2 ring-slate-50">
                +{group.members.length - 6}
              </span>
            )}
          </div>
        </div>
        <Button onClick={() => openExpenseForm()}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add expense
        </Button>
      </header>

      <nav
        className="mt-6 flex gap-1 overflow-x-auto border-b border-slate-200 [scrollbar-width:none]"
        aria-label="Group sections"
      >
        {TABS.map((tab) => (
          <NavLink
            key={tab.label}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `-mb-px whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm font-medium transition-colors sm:px-3 ${
                isActive
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
              }`
            }
          >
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
