import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { authApi, expensesApi, groupsApi, settlementsApi } from '../../api/endpoints.js';
import { renderApp } from '../../test/renderApp.jsx';
import { todayInputValue } from '../../lib/dates.js';
import {
  apiError,
  asha,
  bilal,
  chitra,
  groupAsMember,
  page,
  testExpense,
  testGroup,
  testSettlement,
  unsettledBalances,
} from '../../test/apiMocks.js';

vi.mock('../../api/endpoints.js', () => ({
  authApi: { getMe: vi.fn(), logout: vi.fn() },
  groupsApi: {
    list: vi.fn(),
    get: vi.fn(),
    balances: vi.fn(),
    addMember: vi.fn(),
    removeMember: vi.fn(),
    remove: vi.fn(),
    update: vi.fn(),
  },
  dashboardApi: { summary: vi.fn() },
  expensesApi: { list: vi.fn(), create: vi.fn(), replace: vi.fn(), remove: vi.fn() },
  settlementsApi: { list: vi.fn(), create: vi.fn(), remove: vi.fn() },
}));

/** Opens a group tab as `me`, where `group` is what the API says about the group. */
function openGroup(path, { me = asha, group = testGroup } = {}) {
  authApi.getMe.mockResolvedValue({ user: me });
  groupsApi.get.mockResolvedValue({ group });
  return renderApp(`/groups/g1${path}`);
}

beforeEach(() => {
  vi.resetAllMocks();
  groupsApi.list.mockResolvedValue({ groups: [] });
  groupsApi.balances.mockResolvedValue(unsettledBalances);
  expensesApi.list.mockResolvedValue(page([testExpense], 'expenses'));
  settlementsApi.list.mockResolvedValue(page([testSettlement], 'settlements'));
});

describe('Balances tab', () => {
  it("shows everyone's balance and who should pay whom", async () => {
    openGroup('/balances');

    const balances = within(await screen.findByRole('region', { name: 'Balances' }));
    expect(balances.getByText('Asha Rao (you)')).toBeInTheDocument();
    expect(balances.getByText(/gets back\s+₹2,000\.00/)).toBeInTheDocument();
    expect(balances.getAllByText(/owes\s+₹1,000\.00/)).toHaveLength(2);

    const suggested = within(screen.getByRole('region', { name: 'Suggested payments' }));
    // Asha pays, so she can settle her own payment but not record Chitra's for her.
    expect(suggested.getAllByRole('button')).toHaveLength(1);
    expect(suggested.getByRole('button', { name: 'Settle up' })).toBeInTheDocument();
  });

  it('explains how many payments simplification saves, only when it saves some', async () => {
    groupsApi.balances.mockResolvedValue({
      ...unsettledBalances,
      stats: { paymentsWithoutSimplification: 5, paymentsWithSimplification: 2 },
    });
    openGroup('/balances');

    expect(await screen.findByText(/5 payments/)).toBeInTheDocument();
    expect(screen.getByText(/settles the whole group in/)).toHaveTextContent('2');
  });

  it('celebrates when everyone is settled up', async () => {
    groupsApi.balances.mockResolvedValue({
      balances: [asha, bilal, chitra].map((user) => ({ user, netPaise: 0 })),
      suggestedPayments: [],
      stats: { paymentsWithoutSimplification: 0, paymentsWithSimplification: 0 },
    });
    openGroup('/balances');

    expect(await screen.findByText('Everyone is settled up. Nothing to pay.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Settle up' })).not.toBeInTheDocument();
  });

  it('settles a suggested payment with a UPI link, records it and refreshes balances', async () => {
    settlementsApi.create.mockResolvedValue({ settlement: { _id: 's2' } });
    const user = userEvent.setup();
    openGroup('/balances');

    await user.click(await screen.findByRole('button', { name: 'Settle up' }));

    const dialog = within(screen.getByRole('dialog', { name: 'You → Bilal Khan' }));
    expect(dialog.getByLabelText('Amount (₹)')).toHaveValue('1000.00');
    const upiLink = dialog.getByRole('link', { name: 'Open UPI app' });
    const params = new URL(upiLink.getAttribute('href')).searchParams;
    expect(upiLink.getAttribute('href')).toMatch(/^upi:\/\/pay\?/);
    expect(params.get('pa')).toBe('bilal@okaxis');
    expect(params.get('am')).toBe('1000.00');
    expect(params.get('cu')).toBe('INR');

    await user.click(dialog.getByRole('button', { name: 'Record payment' }));

    await waitFor(() =>
      expect(settlementsApi.create).toHaveBeenCalledWith('g1', {
        from: 'u1',
        to: 'u2',
        amountPaise: 100000,
        note: '',
        date: todayInputValue(),
      }),
    );
    expect(await screen.findByText('Recorded ₹1,000.00 payment')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(groupsApi.balances).toHaveBeenCalledTimes(2));
  });

  it("offers 'Mark received' to the person being paid, without a UPI link", async () => {
    const user = userEvent.setup();
    openGroup('/balances', { me: bilal, group: groupAsMember });

    const buttons = await screen.findAllByRole('button', { name: 'Mark received' });
    expect(buttons).toHaveLength(2);
    await user.click(buttons[0]);

    const dialog = within(screen.getByRole('dialog', { name: 'Asha Rao → You' }));
    expect(dialog.queryByRole('link', { name: 'Open UPI app' })).not.toBeInTheDocument();
  });
});

describe('Expenses tab', () => {
  it("lists expenses from the current user's point of view", async () => {
    openGroup('');

    expect(await screen.findByText('Dinner at the shack')).toBeInTheDocument();
    expect(screen.getByText(/Bilal Khan paid ₹3,000\.00/)).toBeInTheDocument();
    expect(screen.getByText('you borrowed')).toBeInTheDocument();
    expect(screen.getByText('₹1,000.00')).toBeInTheDocument();
  });

  it("hides edit and delete from members who didn't create the expense", async () => {
    openGroup('', { me: chitra, group: groupAsMember });

    expect(await screen.findByText('Dinner at the shack')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete Dinner at the shack' }),
    ).not.toBeInTheDocument();
  });

  it('deletes an expense after confirmation', async () => {
    expensesApi.remove.mockResolvedValue({});
    const user = userEvent.setup();
    openGroup(''); // Asha owns the group, so she may delete anyone's expense.

    await user.click(await screen.findByRole('button', { name: 'Delete Dinner at the shack' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Delete expense?' }));
    expect(dialog.getByText(/₹3,000\.00/)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(expensesApi.remove).toHaveBeenCalledWith('g1', 'e1'));
    expect(await screen.findByText('Expense deleted')).toBeInTheDocument();
  });

  it('shows an empty state with a way to add the first expense', async () => {
    expensesApi.list.mockResolvedValue(page([], 'expenses'));
    openGroup('');

    expect(await screen.findByText('No expenses yet')).toBeInTheDocument();
  });
});

describe('Payments tab', () => {
  it('lists recorded payments with their note', async () => {
    openGroup('/settlements');

    const payments = within(await screen.findByRole('region', { name: 'Payments' }));
    expect(await payments.findByText('Chitra Iyer')).toBeInTheDocument();
    expect(payments.getByText(/GPay/)).toBeInTheDocument();
    expect(payments.getByText('₹1,000.00')).toBeInTheDocument();
  });

  it('lets either person in a payment remove it, but not other members', async () => {
    // Chitra paid Bilal (testSettlement); Asha paid Chitra. Bilal is a member, not the owner.
    settlementsApi.list.mockResolvedValue(
      page(
        [
          testSettlement,
          {
            ...testSettlement,
            _id: 's2',
            from: { _id: asha._id, name: asha.name },
            to: { _id: chitra._id, name: chitra.name },
            createdBy: { _id: asha._id, name: asha.name },
          },
        ],
        'settlements',
      ),
    );
    openGroup('/settlements', { me: bilal, group: groupAsMember });

    const payments = within(await screen.findByRole('region', { name: 'Payments' }));
    await payments.findByText('Asha Rao');
    expect(payments.getAllByRole('listitem')).toHaveLength(2);
    // Only the payment Bilal received is removable by him, although Chitra recorded it.
    expect(payments.getAllByRole('button', { name: 'Remove payment' })).toHaveLength(1);
  });

  it('removes a payment after confirmation, and reports a failure', async () => {
    settlementsApi.remove.mockRejectedValueOnce(
      apiError(403, 'FORBIDDEN', 'Only the person who recorded this payment can remove it'),
    );
    const user = userEvent.setup();
    openGroup('/settlements');

    await user.click(await screen.findByRole('button', { name: 'Remove payment' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Remove this payment?' })).getByRole('button', {
        name: 'Remove',
      }),
    );

    expect(
      await screen.findByText('Only the person who recorded this payment can remove it'),
    ).toBeInTheDocument();
    expect(settlementsApi.remove).toHaveBeenCalledWith('g1', 's1');
  });
});

describe('Members tab', () => {
  it('lets the owner add a member by email', async () => {
    groupsApi.addMember.mockResolvedValue({ group: testGroup });
    const user = userEvent.setup();
    openGroup('/members');

    await user.type(await screen.findByLabelText('Email of the person to add'), 'dev@example.com');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(groupsApi.addMember).toHaveBeenCalledWith('g1', 'dev@example.com'));
    expect(await screen.findByText('Member added')).toBeInTheDocument();
  });

  it('explains next to the field when the email has no account', async () => {
    groupsApi.addMember.mockRejectedValue(
      apiError(404, 'NOT_FOUND', 'No FairShare account uses that email'),
    );
    const user = userEvent.setup();
    openGroup('/members');

    await user.type(await screen.findByLabelText('Email of the person to add'), 'who@example.com');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('No FairShare account uses that email')).toBeInTheDocument();
    expect(screen.getByLabelText('Email of the person to add')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('keeps the owner on the page when deleting an unsettled group fails', async () => {
    groupsApi.remove.mockRejectedValue(
      apiError(409, 'CONFLICT', 'Settle all balances before deleting the group'),
    );
    const user = userEvent.setup();
    const { router } = openGroup('/members');

    await user.click(await screen.findByRole('button', { name: 'Delete group' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Delete “Goa Trip”?' })).getByRole('button', {
        name: 'Delete',
      }),
    );

    expect(
      await screen.findByText('Settle all balances before deleting the group'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/groups/g1/members');
  });

  it('lets a member leave and returns them to the dashboard', async () => {
    groupsApi.removeMember.mockResolvedValue({});
    const user = userEvent.setup();
    const { router } = openGroup('/members', { me: bilal, group: groupAsMember });

    // A member sees only their own Leave button, no Remove buttons and no group settings.
    expect(await screen.findByRole('button', { name: 'Leave' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete group' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Leave this group?' })).getByRole('button', {
        name: 'Leave group',
      }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(groupsApi.removeMember).toHaveBeenCalledWith('g1', 'u2');
    expect(await screen.findByText('You left “Goa Trip”')).toBeInTheDocument();
  });
});
