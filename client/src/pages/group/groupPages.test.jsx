import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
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
  settlementsApi: { list: vi.fn(), create: vi.fn(), remove: vi.fn(), respond: vi.fn() },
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
    expect(suggested.getByRole('button', { name: 'Pay via UPI' })).toBeInTheDocument();
  });

  it('explains how many payments simplification saves, only when it saves some', async () => {
    groupsApi.balances.mockResolvedValue({
      ...unsettledBalances,
      stats: { paymentsWithoutSimplification: 5, paymentsWithSimplification: 2 },
    });
    openGroup('/balances');

    expect(await screen.findByText(/5 payments/)).toBeInTheDocument();
    expect(screen.getByText(/settles the whole group in/)).toHaveTextContent('2');
    // Without the server's guarantee, it doesn't claim the plan is the best possible.
    expect(screen.queryByText(/fewest\s+possible/)).not.toBeInTheDocument();
  });

  it('says when the plan is proven to be the fewest payments possible', async () => {
    groupsApi.balances.mockResolvedValue({
      ...unsettledBalances,
      stats: {
        paymentsWithoutSimplification: 2,
        paymentsWithSimplification: 2,
        provablyMinimal: true,
      },
    });
    openGroup('/balances');

    expect(await screen.findByText(/is the fewest\s+possible/)).toHaveTextContent(
      '2 payments is the fewest possible',
    );
  });

  it('celebrates when everyone is settled up', async () => {
    groupsApi.balances.mockResolvedValue({
      balances: [asha, bilal, chitra].map((user) => ({ user, netPaise: 0 })),
      suggestedPayments: [],
      stats: { paymentsWithoutSimplification: 0, paymentsWithSimplification: 0 },
    });
    openGroup('/balances');

    expect(await screen.findByText('Everyone is settled up. Nothing to pay.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Settle up|Pay via UPI/ })).not.toBeInTheDocument();
  });

  it('settles a suggested payment with a UPI link, records it and refreshes balances', async () => {
    settlementsApi.create.mockResolvedValue({
      settlement: {
        _id: 's2',
        from: { _id: asha._id, name: asha.name },
        to: { _id: bilal._id, name: bilal.name },
        amountPaise: 100000,
        status: 'pending',
      },
    });
    const user = userEvent.setup();
    openGroup('/balances');

    await user.click(await screen.findByRole('button', { name: 'Pay via UPI' }));

    const dialog = within(screen.getByRole('dialog', { name: 'You → Bilal Khan' }));
    expect(dialog.getByLabelText('Amount (₹)')).toHaveValue('1000.00');
    const upiLink = dialog.getByRole('link', { name: 'Open UPI app' });
    const params = new URL(upiLink.getAttribute('href')).searchParams;
    expect(upiLink.getAttribute('href')).toMatch(/^upi:\/\/pay\?/);
    expect(params.get('pa')).toBe('bilal@okaxis');
    expect(params.get('am')).toBe('1000.00');
    expect(params.get('cu')).toBe('INR');
    // The same payment as a QR code, for paying from a laptop with a phone.
    expect(dialog.getByTestId('upi-qr')).toBeInTheDocument();
    expect(dialog.getByTitle('UPI QR code to pay Bilal Khan ₹1,000.00')).toBeInTheDocument();
    expect(dialog.getByText(/Bilal Khan will be asked to confirm/)).toBeInTheDocument();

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
    expect(await screen.findByText('₹1,000.00 sent to Bilal Khan to confirm')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(groupsApi.balances).toHaveBeenCalledTimes(2));
  });

  it('notes a payment made through the UPI app, and copies the UPI ID', async () => {
    const user = userEvent.setup();
    openGroup('/balances');

    await user.click(await screen.findByRole('button', { name: 'Pay via UPI' }));
    const dialog = within(screen.getByRole('dialog', { name: 'You → Bilal Khan' }));

    await user.click(dialog.getByRole('button', { name: 'bilal@okaxis' }));
    expect(await navigator.clipboard.readText()).toBe('bilal@okaxis');
    expect(await screen.findByText('UPI ID copied')).toBeInTheDocument();

    // Opening the UPI app fills an empty note, but never replaces one the user typed.
    const upiLink = dialog.getByRole('link', { name: 'Open UPI app' });
    upiLink.addEventListener('click', (event) => event.preventDefault()); // jsdom can't open upi://
    await user.click(upiLink);
    expect(dialog.getByLabelText('Note (optional)')).toHaveValue('UPI');
    await user.clear(dialog.getByLabelText('Note (optional)'));
    await user.type(dialog.getByLabelText('Note (optional)'), 'Rent share');
    await user.click(upiLink);
    expect(dialog.getByLabelText('Note (optional)')).toHaveValue('Rent share');
  });

  it("offers 'Mark received' to the person being paid, without a UPI link", async () => {
    const user = userEvent.setup();
    openGroup('/balances', { me: bilal, group: groupAsMember });

    const buttons = await screen.findAllByRole('button', { name: 'Mark received' });
    expect(buttons).toHaveLength(2);
    await user.click(buttons[0]);

    const dialog = within(screen.getByRole('dialog', { name: 'Asha Rao → You' }));
    expect(dialog.queryByRole('link', { name: 'Open UPI app' })).not.toBeInTheDocument();
    expect(dialog.queryByTestId('upi-qr')).not.toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Confirm received' })).toBeInTheDocument();
    expect(dialog.getByText(/balances update straight away/)).toBeInTheDocument();
  });

  it('still offers Pay via UPI when the payee has no UPI ID, and explains what to do', async () => {
    const user = userEvent.setup();
    openGroup('/settlements');

    await user.click(await screen.findByRole('button', { name: 'Record a payment' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Record a payment' }));
    await user.selectOptions(dialog.getByLabelText('Paid to'), 'Chitra Iyer');
    await user.type(dialog.getByLabelText('Amount (₹)'), '500');

    expect(dialog.getByText('Pay via UPI')).toBeInTheDocument();
    expect(
      dialog.getByText(/Chitra Iyer hasn't added a UPI ID to FairShare yet/),
    ).toBeInTheDocument();
    expect(dialog.queryByTestId('upi-qr')).not.toBeInTheDocument();

    await user.click(
      dialog.getByRole('button', { name: 'Copy a message asking for their UPI ID' }),
    );
    const message = await navigator.clipboard.readText();
    expect(message).toMatch(/^Hi Chitra, please add your UPI ID in FairShare/);
    expect(message).toContain('₹500.00');

    // Receiving money without a UPI ID of your own: a pointer to add one.
    await user.selectOptions(dialog.getByLabelText('Paid by'), 'Bilal Khan');
    await user.selectOptions(dialog.getByLabelText('Paid to'), 'You');
    expect(dialog.queryByText('Pay via UPI')).not.toBeInTheDocument();
    expect(dialog.getByRole('link', { name: 'Add your UPI ID' })).toHaveAttribute(
      'href',
      '/profile',
    );
  });

  it('lists payments waiting for confirmation, with Confirm for the receiver only', async () => {
    const pending = {
      _id: 's9',
      from: { _id: asha._id, name: asha.name },
      to: { _id: bilal._id, name: bilal.name },
      amountPaise: 100000,
      note: 'GPay',
    };
    groupsApi.balances.mockResolvedValue({ ...unsettledBalances, pendingPayments: [pending] });
    settlementsApi.respond.mockResolvedValue({ settlement: { ...pending, status: 'confirmed' } });
    const user = userEvent.setup();

    // Asha, the payer, sees it's waiting on Bilal, and isn't invited to pay again.
    openGroup('/balances');
    const asPayer = within(await screen.findByRole('region', { name: 'Waiting for confirmation' }));
    expect(asPayer.getByText(/Counts once Bilal Khan confirms it/)).toBeInTheDocument();
    expect(asPayer.queryByRole('button', { name: /Confirm/ })).not.toBeInTheDocument();
    const suggested = within(screen.getByRole('region', { name: 'Suggested payments' }));
    expect(suggested.getByText('Awaiting confirmation')).toBeInTheDocument();
    expect(
      suggested.queryByRole('button', { name: /Settle up|Pay via UPI/ }),
    ).not.toBeInTheDocument();
    cleanup();

    // Bilal, the receiver, can confirm it.
    openGroup('/balances', { me: bilal, group: groupAsMember });
    const asReceiver = within(
      await screen.findByRole('region', { name: 'Waiting for confirmation' }),
    );
    await user.click(
      asReceiver.getByRole('button', { name: "Confirm Asha Rao's ₹1,000.00 payment" }),
    );

    await waitFor(() =>
      expect(settlementsApi.respond).toHaveBeenCalledWith('g1', 's9', 'confirmed'),
    );
    expect(await screen.findByText('Confirmed: Asha Rao paid you ₹1,000.00')).toBeInTheDocument();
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

  it('shows whether each payment is confirmed, pending or rejected', async () => {
    settlementsApi.list.mockResolvedValue(
      page(
        [
          { ...testSettlement, status: 'pending' },
          { ...testSettlement, _id: 's2', status: 'rejected' },
          { ...testSettlement, _id: 's3' }, // recorded before statuses existed
        ],
        'settlements',
      ),
    );
    openGroup('/settlements');

    const payments = within(await screen.findByRole('region', { name: 'Payments' }));
    expect(await payments.findByText('Awaiting confirmation')).toBeInTheDocument();
    expect(payments.getByText('Rejected')).toBeInTheDocument();
    expect(payments.getByText('Confirmed')).toBeInTheDocument();
    // Asha owns the group but didn't receive these, so she can't confirm them.
    expect(payments.queryByRole('button', { name: /^Confirm/ })).not.toBeInTheDocument();
  });

  it('lets the receiver confirm or reject a pending payment', async () => {
    // Chitra says she paid Bilal; Bilal is the receiver.
    settlementsApi.list.mockResolvedValue(
      page(
        [
          { ...testSettlement, status: 'pending' },
          { ...testSettlement, _id: 's2', amountPaise: 50000, status: 'pending' },
        ],
        'settlements',
      ),
    );
    settlementsApi.respond.mockResolvedValue({ settlement: { ...testSettlement } });
    const user = userEvent.setup();
    openGroup('/settlements', { me: bilal, group: groupAsMember });

    await user.click(
      await screen.findByRole('button', { name: "Confirm Chitra Iyer's ₹1,000.00 payment" }),
    );
    await waitFor(() =>
      expect(settlementsApi.respond).toHaveBeenCalledWith('g1', 's1', 'confirmed'),
    );

    // Rejecting asks first, because it can't be undone.
    await user.click(screen.getByRole('button', { name: "Reject Chitra Iyer's ₹500.00 payment" }));
    const dialog = within(screen.getByRole('dialog', { name: "Reject Chitra Iyer's payment?" }));
    expect(dialog.getByText(/Only reject it if you never received ₹500\.00/)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Reject payment' }));

    await waitFor(() =>
      expect(settlementsApi.respond).toHaveBeenCalledWith('g1', 's2', 'rejected'),
    );
    expect(await screen.findByText("Rejected Chitra Iyer's ₹500.00 payment")).toBeInTheDocument();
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
