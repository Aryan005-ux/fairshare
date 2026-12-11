import { useState } from 'react';
import { useOutletContext } from 'react-router';
import { ArrowRightLeft, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useDeleteSettlement, useSettlements } from '../../hooks/useSettlements.js';
import { formatCalendarDate } from '../../lib/dates.js';
import { formatINR } from '../../lib/money.js';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/display.jsx';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/feedback.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { SettleUpModal } from '../../components/settlements/SettleUpModal.jsx';

export default function SettlementsTab() {
  const { group, members, currentUser, isOwner } = useOutletContext();
  const [page, setPage] = useState(1);
  const [recording, setRecording] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const settlementsQuery = useSettlements(group._id, { page });
  const deleteSettlement = useDeleteSettlement(group._id);
  const name = (person) => (person._id === currentUser._id ? 'You' : person.name);

  async function confirmDelete() {
    try {
      await deleteSettlement.mutateAsync(pendingDelete._id);
      toast.success('Payment removed');
      if (settlementsQuery.data?.settlements.length === 1 && page > 1) setPage(page - 1);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setPendingDelete(null);
    }
  }

  return (
    <section aria-label="Payments">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Money paid back between members.</p>
        <Button variant="secondary" size="sm" onClick={() => setRecording(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Record a payment
        </Button>
      </div>

      {settlementsQuery.isPending && <Spinner label="Loading payments" />}
      {settlementsQuery.isError && (
        <ErrorState error={settlementsQuery.error} onRetry={settlementsQuery.refetch} />
      )}
      {settlementsQuery.isSuccess &&
        (settlementsQuery.data.settlements.length === 0 ? (
          <EmptyState
            icon={ArrowRightLeft}
            title="No payments yet"
            description="When someone pays a friend back, record it here and the balances update instantly."
          />
        ) : (
          <>
            <Card>
              <ul className="divide-y divide-slate-100">
                {settlementsQuery.data.settlements.map((settlement) => {
                  // Matches the API: either person in the payment, or the owner.
                  const canDelete =
                    isOwner || [settlement.from._id, settlement.to._id].includes(currentUser._id);
                  return (
                    <li key={settlement._id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                        <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="text-slate-900">
                          <span className="font-medium">{name(settlement.from)}</span> paid{' '}
                          <span className="font-medium">{name(settlement.to)}</span>
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {formatCalendarDate(settlement.date)}
                          {settlement.note && ` · ${settlement.note}`}
                        </p>
                      </div>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatINR(settlement.amountPaise)}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setPendingDelete(settlement)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label="Remove payment"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
            <Pagination
              page={page}
              totalPages={settlementsQuery.data.meta.totalPages}
              onPageChange={setPage}
              isFetching={settlementsQuery.isFetching}
            />
          </>
        ))}

      {recording && (
        <SettleUpModal
          group={group}
          members={members}
          currentUser={currentUser}
          onClose={() => setRecording(false)}
        />
      )}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        loading={deleteSettlement.isPending}
        title="Remove this payment?"
        confirmLabel="Remove"
        message="The amount will be added back to the balances, as if it was never paid."
      />
    </section>
  );
}
