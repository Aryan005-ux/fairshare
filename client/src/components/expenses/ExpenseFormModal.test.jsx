import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expensesApi } from '../../api/endpoints.js';
import { renderWithProviders } from '../../test/renderApp.jsx';
import { ExpenseFormModal } from './ExpenseFormModal.jsx';

vi.mock('../../api/endpoints.js', () => ({
  authApi: {},
  groupsApi: {},
  dashboardApi: {},
  expensesApi: { create: vi.fn(), replace: vi.fn() },
  settlementsApi: {},
}));

const members = [
  { _id: 'a1', name: 'Asha Rao', email: 'asha@example.com' },
  { _id: 'b2', name: 'Bilal Khan', email: 'bilal@example.com' },
  { _id: 'c3', name: 'Chitra Iyer', email: 'chitra@example.com' },
];
const group = { _id: 'g1', name: 'Goa trip' };

function renderForm(props = {}) {
  const onClose = vi.fn();
  renderWithProviders(
    <ExpenseFormModal
      group={group}
      members={members}
      currentUser={members[0]}
      onClose={onClose}
      {...props}
    />,
  );
  return { onClose, user: userEvent.setup() };
}

const shareOf = (name) => screen.getByLabelText(`${name} share`);
const splitStatus = () => within(screen.getByRole('group', { name: 'Split' })).getByRole('status');

beforeEach(() => {
  vi.resetAllMocks();
  expensesApi.create.mockResolvedValue({ expense: { _id: 'e1' } });
});

describe('ExpenseFormModal split preview', () => {
  it('splits ₹100 three ways to the paisa, giving the extra paisa by user id like the server', async () => {
    const { user } = renderForm();

    await user.type(screen.getByLabelText('Amount (₹)'), '100');

    expect(shareOf('Asha Rao')).toHaveTextContent('₹33.34');
    expect(shareOf('Bilal Khan')).toHaveTextContent('₹33.33');
    expect(shareOf('Chitra Iyer')).toHaveTextContent('₹33.33');
  });

  it('blocks saving until exact amounts add up to the total', async () => {
    const { user } = renderForm();

    await user.type(screen.getByLabelText('Description'), 'Dinner');
    await user.type(screen.getByLabelText('Amount (₹)'), '100');
    await user.click(screen.getByRole('radio', { name: 'Exact amounts' }));
    await user.click(screen.getByRole('checkbox', { name: /Chitra Iyer/ })); // leave Chitra out
    await user.type(screen.getByLabelText('Asha Rao amount'), '60');
    await user.type(screen.getByLabelText('Bilal Khan amount'), '20');

    expect(splitStatus()).toHaveTextContent('₹20.00 left to assign');
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeDisabled();

    await user.clear(screen.getByLabelText('Bilal Khan amount'));
    await user.type(screen.getByLabelText('Bilal Khan amount'), '40');
    expect(splitStatus()).toHaveTextContent('Amounts match the total');

    await user.click(screen.getByRole('button', { name: 'Add expense' }));

    expect(expensesApi.create).toHaveBeenCalledWith(
      'g1',
      expect.objectContaining({
        description: 'Dinner',
        amountPaise: 10_000,
        paidBy: 'a1',
        splitType: 'exact',
        participants: [
          { user: 'a1', value: 6_000 },
          { user: 'b2', value: 4_000 },
        ],
      }),
    );
  });

  it('requires percentages to total 100%', async () => {
    const { user } = renderForm();

    await user.type(screen.getByLabelText('Amount (₹)'), '999');
    await user.click(screen.getByRole('radio', { name: 'Percentages' }));
    await user.type(screen.getByLabelText('Asha Rao percentage'), '50');
    await user.type(screen.getByLabelText('Bilal Khan percentage'), '25');
    await user.type(screen.getByLabelText('Chitra Iyer percentage'), '20');

    expect(splitStatus()).toHaveTextContent('Percentages add up to 95% (need 100%)');

    await user.clear(screen.getByLabelText('Chitra Iyer percentage'));
    await user.type(screen.getByLabelText('Chitra Iyer percentage'), '25');

    expect(splitStatus()).toHaveTextContent('Adds up to 100%');
    expect(shareOf('Asha Rao')).toHaveTextContent('₹499.50');
    expect(shareOf('Bilal Khan')).toHaveTextContent('₹249.75');
    expect(shareOf('Chitra Iyer')).toHaveTextContent('₹249.75');
  });

  it('pre-fills the form when editing and sends a replace request', async () => {
    expensesApi.replace.mockResolvedValue({ expense: { _id: 'e9' } });
    const expense = {
      _id: 'e9',
      description: 'Cab to airport',
      amountPaise: 90_000,
      paidBy: { _id: 'b2', name: 'Bilal Khan' },
      splitType: 'shares',
      splits: [
        { user: { _id: 'a1', name: 'Asha Rao' }, amountPaise: 60_000, value: 2 },
        { user: { _id: 'b2', name: 'Bilal Khan' }, amountPaise: 30_000, value: 1 },
      ],
      category: 'transport',
      date: '2026-12-05T00:00:00.000Z',
    };
    const { user, onClose } = renderForm({ expense });

    expect(screen.getByRole('heading', { name: 'Edit expense' })).toBeInTheDocument();
    expect(screen.getByLabelText('Amount (₹)')).toHaveValue('900.00');
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-05');
    expect(screen.getByRole('checkbox', { name: /Chitra Iyer/ })).not.toBeChecked();
    expect(shareOf('Asha Rao')).toHaveTextContent('₹600.00');

    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(expensesApi.replace).toHaveBeenCalledWith(
      'g1',
      'e9',
      expect.objectContaining({
        splitType: 'shares',
        paidBy: 'b2',
        participants: [
          { user: 'a1', value: 2 },
          { user: 'b2', value: 1 },
        ],
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });
});

describe('ExpenseFormModal itemised bill', () => {
  const billStatus = () =>
    within(screen.getByRole('group', { name: 'Items on the bill' })).getByRole('status');

  it('splits a bill item by item, spreads GST by what each person had, and sends the lines', async () => {
    const { user } = renderForm();
    await user.type(screen.getByLabelText('Description'), 'Cafe dinner');
    await user.click(screen.getByRole('radio', { name: 'Itemised bill' }));

    // Pizza for Asha and Bilal (everyone is ticked to start, so untick Chitra).
    await user.type(screen.getByLabelText('Item 1 name'), 'Pizza');
    await user.type(screen.getByLabelText('Item 1 price'), '600');
    await user.click(
      within(screen.getByRole('group', { name: 'Who had Pizza' })).getByRole('button', {
        name: 'Chitra',
      }),
    );
    // Salad just for Chitra.
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByLabelText('Item 2 name'), 'Salad');
    await user.type(screen.getByLabelText('Item 2 price'), '600');
    const salad = within(screen.getByRole('group', { name: 'Who had Salad' }));
    await user.click(salad.getByRole('button', { name: 'Clear' }));
    await user.click(salad.getByRole('button', { name: 'Chitra' }));
    // 5% GST on ₹1,200 of food.
    await user.click(screen.getByRole('button', { name: 'GST: 5% of the items' }));

    expect(screen.getByLabelText('GST')).toHaveValue('60.00');
    expect(screen.getByTestId('bill-total')).toHaveTextContent('₹1,260.00');
    expect(shareOf('You')).toHaveTextContent('₹315.00');
    expect(shareOf('Bilal')).toHaveTextContent('₹315.00');
    expect(shareOf('Chitra')).toHaveTextContent('₹630.00');
    expect(billStatus()).toHaveTextContent('2 items split between 3 people');

    await user.click(screen.getByRole('button', { name: 'Add expense' }));

    expect(expensesApi.create).toHaveBeenCalledWith('g1', {
      description: 'Cafe dinner',
      amountPaise: 126_000,
      paidBy: 'a1',
      splitType: 'itemized',
      items: [
        { name: 'Pizza', amountPaise: 60_000, sharedBy: ['a1', 'b2'] },
        { name: 'Salad', amountPaise: 60_000, sharedBy: ['c3'] },
      ],
      taxPaise: 6_000,
      servicePaise: 0,
      category: 'other',
      date: expect.any(String),
    });
  });

  it("says what's missing and blocks saving until the bill is complete", async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole('radio', { name: 'Itemised bill' }));
    await user.type(screen.getByLabelText('Item 1 name'), 'Chai');

    expect(billStatus()).toHaveTextContent('Enter a price for "Chai"');
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeDisabled();

    await user.type(screen.getByLabelText('Item 1 price'), '40');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(billStatus()).toHaveTextContent('Choose who had "Chai"');
  });

  it('reopens a saved bill with its items, sharers, GST and service charge', () => {
    renderForm({
      expense: {
        _id: 'e7',
        description: 'Cafe dinner',
        amountPaise: 138_000,
        paidBy: { _id: 'a1', name: 'Asha Rao' },
        splitType: 'itemized',
        splits: [],
        items: [
          { name: 'Pizza', amountPaise: 60_000, sharedBy: ['a1', 'b2'] },
          { name: 'Beer', amountPaise: 60_000, sharedBy: ['a1'] },
        ],
        taxPaise: 6_000,
        servicePaise: 12_000,
        category: 'food',
        date: '2026-12-05T00:00:00.000Z',
      },
    });

    expect(screen.getByLabelText('Item 2 name')).toHaveValue('Beer');
    expect(screen.getByLabelText('Service charge')).toHaveValue('120.00');
    expect(screen.getByTestId('bill-total')).toHaveTextContent('₹1,380.00');
    // Asha had half the pizza and all the beer: ₹900 of ₹1,200, so 75% of the ₹180 extras.
    expect(shareOf('You')).toHaveTextContent('₹1,035.00');
    expect(shareOf('Bilal')).toHaveTextContent('₹345.00');
  });
});
