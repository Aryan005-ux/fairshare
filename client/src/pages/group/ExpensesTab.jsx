import { useState } from 'react';
import { useOutletContext } from 'react-router';
import { Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useDeleteExpense, useExpenses } from '../../hooks/useExpenses.js';
import { CATEGORIES, getCategory } from '../../lib/categories.js';
import { formatCalendarDate } from '../../lib/dates.js';
import { formatINR } from '../../lib/money.js';
import { Button } from '../../components/ui/Button.jsx';
import { Select } from '../../components/ui/Field.jsx';
import { Card } from '../../components/ui/display.jsx';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/feedback.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';

const SPLIT_DESCRIPTIONS = {
  equal: 'equally',
  exact: 'by exact amounts',
  percentage: 'by percentage',
  shares: 'by shares',
  itemized: 'item by item',
};

/** "you lent ₹600" / "you borrowed ₹300" from the current user's point of view. */
function myPosition(expense, userId) {
  const myShare = expense.splits.find((s) => s.user._id === userId)?.amountPaise ?? 0;
  if (expense.paidBy._id === userId) {
    const lent = expense.amountPaise - myShare;
    return lent > 0
      ? { label: 'you lent', paise: lent, tone: 'text-owed' }
      : { label: 'only you', paise: null, tone: 'text-slate-400' };
  }
  return myShare > 0
    ? { label: 'you borrowed', paise: myShare, tone: 'text-owes' }
    : { label: 'not involved', paise: null, tone: 'text-slate-400' };
}

function ExpenseRow({ expense, currentUserId, canModify, onEdit, onDelete }) {
  const category = getCategory(expense.category);
  const Icon = category.icon;
  const position = myPosition(expense, currentUserId);
  const payer = expense.paidBy._id === currentUserId ? 'You' : expense.paidBy.name;

  return (
    <li className="group flex items-center gap-3 px-4 py-3 sm:px-5">
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${category.tint}`}
      >
        <Icon className="h-5 w-5" aria-label={category.label} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-900">{expense.description}</p>
        <p className="text-xs text-slate-500 sm:truncate">
          {formatCalendarDate(expense.date)} · {payer} paid {formatINR(expense.amountPaise)}
          <span className="hidden sm:inline">
            {' '}
            · split {SPLIT_DESCRIPTIONS[expense.splitType]} among {expense.splits.length}
          </span>
        </p>
      </div>
      <div className="text-right">
        <p className={`text-xs ${position.tone}`}>{position.label}</p>
        {position.paise !== null && (
          <p className={`text-sm font-semibold tabular-nums ${position.tone}`}>
            {formatINR(position.paise)}
          </p>
        )}
      </div>
      {canModify && (
        <div className="flex gap-0.5 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
          <button
            type="button"
            onClick={onEdit}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label={`Edit ${expense.description}`}
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
            aria-label={`Delete ${expense.description}`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}
    </li>
  );
}

export default function ExpensesTab() {
  const { group, currentUser, isOwner, openExpenseForm } = useOutletContext();
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const expensesQuery = useExpenses(group._id, { page, category });
  const deleteExpense = useDeleteExpense(group._id);

  async function confirmDelete() {
    try {
      await deleteExpense.mutateAsync(pendingDelete._id);
      toast.success('Expense deleted');
      // Deleting the last item on a page would leave an empty page; step back one.
      if (expensesQuery.data?.expenses.length === 1 && page > 1) setPage(page - 1);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setPendingDelete(null);
    }
  }

  return (
    <section aria-label="Expenses">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div className="w-48">
          <Select
            label="Category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>
        {expensesQuery.isFetching && !expensesQuery.isPending && <Spinner label="Updating" />}
      </div>

      {expensesQuery.isPending && <Spinner label="Loading expenses" />}
      {expensesQuery.isError && (
        <ErrorState error={expensesQuery.error} onRetry={expensesQuery.refetch} />
      )}
      {expensesQuery.isSuccess &&
        (expensesQuery.data.expenses.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={category ? 'No expenses in this category' : 'No expenses yet'}
            description={
              category
                ? 'Try another category or clear the filter.'
                : 'Add the first shared expense and FairShare will keep the balances.'
            }
            action={
              !category && (
                <Button onClick={() => openExpenseForm()}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add expense
                </Button>
              )
            }
          />
        ) : (
          <>
            <Card>
              <ul className="divide-y divide-slate-100">
                {expensesQuery.data.expenses.map((expense) => (
                  <ExpenseRow
                    key={expense._id}
                    expense={expense}
                    currentUserId={currentUser._id}
                    canModify={isOwner || expense.createdBy._id === currentUser._id}
                    onEdit={() => openExpenseForm(expense)}
                    onDelete={() => setPendingDelete(expense)}
                  />
                ))}
              </ul>
            </Card>
            <Pagination
              page={page}
              totalPages={expensesQuery.data.meta.totalPages}
              onPageChange={setPage}
              isFetching={expensesQuery.isFetching}
            />
          </>
        ))}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        loading={deleteExpense.isPending}
        title="Delete expense?"
        message={
          pendingDelete &&
          `“${pendingDelete.description}” (${formatINR(pendingDelete.amountPaise)}) will be removed and everyone’s balances recalculated.`
        }
      />
    </section>
  );
}
