import { ApiRequestError } from '../api/client.js';

export const unauthorized = () =>
  new ApiRequestError({ status: 401, code: 'UNAUTHORIZED', message: 'Please log in to continue' });

export const testUser = { _id: 'u1', name: 'Asha Rao', email: 'asha@example.com', upiId: '' };

// A three-person group as the API returns it: Asha owns it, Bilal has a UPI ID.
export const asha = { _id: 'u1', name: 'Asha Rao', email: 'asha@example.com', upiId: null };
export const bilal = {
  _id: 'u2',
  name: 'Bilal Khan',
  email: 'bilal@example.com',
  upiId: 'bilal@okaxis',
};
export const chitra = { _id: 'u3', name: 'Chitra Iyer', email: 'chitra@example.com', upiId: null };

export const testGroup = {
  _id: 'g1',
  name: 'Goa Trip',
  description: '',
  myRole: 'owner',
  members: [
    { user: asha, role: 'owner' },
    { user: bilal, role: 'member' },
    { user: chitra, role: 'member' },
  ],
};

/** The same group seen by a non-owner member. */
export const groupAsMember = { ...testGroup, myRole: 'member' };

const nameOnly = ({ _id, name }) => ({ _id, name });

export const testExpense = {
  _id: 'e1',
  description: 'Dinner at the shack',
  amountPaise: 300000,
  paidBy: nameOnly(bilal),
  splitType: 'equal',
  splits: [asha, bilal, chitra].map((u) => ({
    user: nameOnly(u),
    amountPaise: 100000,
    value: null,
  })),
  category: 'food',
  date: '2026-12-10T00:00:00.000Z',
  createdBy: nameOnly(bilal),
};

export const testSettlement = {
  _id: 's1',
  from: nameOnly(chitra),
  to: nameOnly(bilal),
  amountPaise: 100000,
  note: 'GPay',
  date: '2026-12-11T00:00:00.000Z',
  createdBy: nameOnly(chitra),
};

/** Bilal paid ₹3,000 for everyone: Asha and Chitra each owe him ₹1,000. */
export const unsettledBalances = {
  balances: [
    { user: asha, netPaise: -100000 },
    { user: bilal, netPaise: 200000 },
    { user: chitra, netPaise: -100000 },
  ],
  suggestedPayments: [
    { from: asha, to: bilal, amountPaise: 100000 },
    { from: chitra, to: bilal, amountPaise: 100000 },
  ],
  stats: { paymentsWithoutSimplification: 2, paymentsWithSimplification: 2 },
};

export const page = (items, key) => ({
  [key]: items,
  meta: { page: 1, limit: 20, total: items.length, totalPages: 1 },
});

export const apiError = (status, code, message) => new ApiRequestError({ status, code, message });
