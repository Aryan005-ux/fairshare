import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { authApi, dashboardApi, groupsApi, settlementsApi } from '../api/endpoints.js';
import { renderApp } from '../test/renderApp.jsx';
import { apiError, asha, bilal, testGroup, unauthorized } from '../test/apiMocks.js';

vi.mock('../api/endpoints.js', () => ({
  authApi: {
    getMe: vi.fn(),
    register: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  },
  groupsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn() },
  dashboardApi: { summary: vi.fn() },
  expensesApi: { list: vi.fn() },
  settlementsApi: { respond: vi.fn() },
}));

const emptySummary = {
  totals: { youAreOwedPaise: 0, youOwePaise: 0, netPaise: 0 },
  groupCount: 0,
  recentActivity: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  groupsApi.list.mockResolvedValue({ groups: [] });
  dashboardApi.summary.mockResolvedValue(emptySummary);
});

describe('Register page', () => {
  async function fillIn(user, { name = 'Asha Rao', email = 'asha@example.com', password, upiId }) {
    await user.type(await screen.findByLabelText('Name'), name);
    await user.type(screen.getByLabelText('Email'), email);
    await user.type(screen.getByLabelText('Password'), password);
    if (upiId) await user.type(screen.getByLabelText('UPI ID (optional)'), upiId);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
  }

  it('creates the account and lands on the dashboard', async () => {
    authApi.getMe.mockRejectedValue(unauthorized());
    authApi.register.mockResolvedValue({ user: asha });
    const user = userEvent.setup();
    const { router } = renderApp('/register');

    await fillIn(user, { password: 'correct-horse-battery' });

    expect(await screen.findByRole('heading', { name: 'Hi, Asha' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(authApi.register).toHaveBeenCalledWith({
      name: 'Asha Rao',
      email: 'asha@example.com',
      password: 'correct-horse-battery',
      upiId: '',
    });
    expect(screen.getByText('Welcome, Asha!')).toBeInTheDocument();
  });

  it('lets people add their UPI ID while signing up, and checks its format', async () => {
    authApi.getMe.mockRejectedValue(unauthorized());
    authApi.register.mockResolvedValue({ user: { ...asha, upiId: 'asha@okicici' } });
    const user = userEvent.setup();
    renderApp('/register');

    await fillIn(user, { password: 'correct-horse-battery', upiId: 'asha at icici' });
    expect(await screen.findByText('Enter a valid UPI ID, like name@okhdfc')).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();

    const upiField = screen.getByLabelText('UPI ID (optional)');
    await user.clear(upiField);
    await user.type(upiField, 'asha@okicici');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() =>
      expect(authApi.register).toHaveBeenCalledWith(
        expect.objectContaining({ upiId: 'asha@okicici' }),
      ),
    );
    // Already has a UPI ID, so the dashboard doesn't ask for one.
    expect(await screen.findByRole('heading', { name: 'Hi, Asha' })).toBeInTheDocument();
    expect(
      screen.queryByText('Add your UPI ID so friends can pay you back'),
    ).not.toBeInTheDocument();
  });

  it('checks the password before sending anything', async () => {
    authApi.getMe.mockRejectedValue(unauthorized());
    const user = userEvent.setup();
    renderApp('/register');

    await fillIn(user, { password: 'short' });

    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it('shows a taken email next to the email field', async () => {
    authApi.getMe.mockRejectedValue(unauthorized());
    authApi.register.mockRejectedValue(
      apiError(409, 'CONFLICT', 'An account with this email already exists'),
    );
    const user = userEvent.setup();
    renderApp('/register');

    await fillIn(user, { password: 'correct-horse-battery' });

    expect(
      await screen.findByText('An account with this email already exists'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Dashboard', () => {
  it('asks for a UPI ID after login and saves it', async () => {
    authApi.getMe.mockResolvedValue({ user: asha });
    authApi.updateProfile.mockResolvedValue({ user: { ...asha, upiId: 'asha@okicici' } });
    const user = userEvent.setup();
    renderApp('/');

    const prompt = within(
      await screen.findByRole('region', { name: 'Add your UPI ID so friends can pay you back' }),
    );
    await user.click(prompt.getByRole('button', { name: 'Save UPI ID' }));
    expect(await prompt.findByText('Enter your UPI ID, like name@okhdfc')).toBeInTheDocument();

    await user.type(prompt.getByLabelText('Your UPI ID'), 'asha@okicici');
    await user.click(prompt.getByRole('button', { name: 'Save UPI ID' }));

    await waitFor(() =>
      expect(authApi.updateProfile).toHaveBeenCalledWith({ upiId: 'asha@okicici' }),
    );
    expect(
      await screen.findByText('UPI ID saved. Friends can now pay you by QR code.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Add your UPI ID/ })).not.toBeInTheDocument();
  });

  it('remembers "Not now" for the UPI prompt', async () => {
    authApi.getMe.mockResolvedValue({ user: asha });
    const user = userEvent.setup();
    renderApp('/');

    const prompt = await screen.findByRole('region', { name: /Add your UPI ID/ });
    await user.click(within(prompt).getAllByRole('button', { name: 'Not now' })[0]);
    expect(screen.queryByRole('region', { name: /Add your UPI ID/ })).not.toBeInTheDocument();
    expect(localStorage.getItem(`fairshare:upi-prompt-dismissed:${asha._id}`)).toBe('1');
  });

  it('shows totals, groups and recent activity', async () => {
    authApi.getMe.mockResolvedValue({ user: asha });
    groupsApi.list.mockResolvedValue({
      groups: [{ _id: 'g1', name: 'Goa Trip', memberCount: 3, myNetPaise: -100000 }],
    });
    dashboardApi.summary.mockResolvedValue({
      totals: { youAreOwedPaise: 0, youOwePaise: 100000, netPaise: -100000 },
      groupCount: 1,
      recentActivity: [
        {
          type: 'expense',
          _id: 'e1',
          group: { _id: 'g1', name: 'Goa Trip' },
          description: 'Dinner',
          amountPaise: 300000,
          paidBy: { _id: bilal._id, name: bilal.name },
          myShare: 100000,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    renderApp('/');

    const totals = within(await screen.findByRole('region', { name: 'Totals' }));
    expect(await totals.findByText('You owe')).toBeInTheDocument();
    expect(totals.getAllByText(/₹1,000\.00/).length).toBeGreaterThan(0);

    const groupLink = await screen.findByRole('link', { name: /Goa Trip/ });
    expect(groupLink).toHaveAttribute('href', '/groups/g1');
    expect(within(groupLink).getByText('3 members')).toBeInTheDocument();

    expect(screen.getByText(/paid ₹3,000\.00 for/)).toBeInTheDocument();
    expect(screen.getByText(/your share ₹1,000\.00/)).toBeInTheDocument();
  });

  it('asks the user to confirm payments other members say they made to them', async () => {
    authApi.getMe.mockResolvedValue({ user: bilal });
    dashboardApi.summary.mockResolvedValue({
      ...emptySummary,
      pendingConfirmations: [
        {
          _id: 's1',
          group: { _id: 'g1', name: 'Goa Trip' },
          from: { _id: asha._id, name: asha.name },
          amountPaise: 100000,
          note: 'GPay',
        },
      ],
    });
    settlementsApi.respond.mockResolvedValue({ settlement: { _id: 's1', status: 'confirmed' } });
    const user = userEvent.setup();
    renderApp('/');

    const card = within(
      await screen.findByRole('region', { name: '1 payment is waiting for your confirmation' }),
    );
    expect(card.getByText(/says they paid you/)).toHaveTextContent('₹1,000.00');
    expect(card.getByText('Goa Trip · GPay')).toBeInTheDocument();

    await user.click(card.getByRole('button', { name: "Confirm Asha Rao's ₹1,000.00 payment" }));

    await waitFor(() =>
      expect(settlementsApi.respond).toHaveBeenCalledWith('g1', 's1', 'confirmed'),
    );
    await waitFor(() => expect(dashboardApi.summary).toHaveBeenCalledTimes(2));
  });

  it('creates a group and opens it on the Members tab to invite people', async () => {
    authApi.getMe.mockResolvedValue({ user: asha });
    const created = { ...testGroup, members: [{ user: asha, role: 'owner' }] };
    groupsApi.create.mockResolvedValue({ group: created });
    groupsApi.get.mockResolvedValue({ group: created });
    const user = userEvent.setup();
    const { router } = renderApp('/');

    expect(await screen.findByText('No groups yet')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /New group|Create/ })[0]);
    const dialog = within(screen.getByRole('dialog', { name: 'New group' }));
    await user.type(dialog.getByLabelText('Group name'), 'Goa Trip');
    await user.click(dialog.getByRole('button', { name: 'Create group' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/g1/members'));
    expect(groupsApi.create.mock.calls[0][0]).toEqual({ name: 'Goa Trip', description: '' });
    expect(await screen.findByText('Created “Goa Trip”')).toBeInTheDocument();
  });
});

describe('Profile page', () => {
  it('saves a UPI ID', async () => {
    authApi.getMe.mockResolvedValue({ user: asha });
    authApi.updateProfile.mockResolvedValue({ user: { ...asha, upiId: 'asha@okicici' } });
    const user = userEvent.setup();
    renderApp('/profile');

    const saveButton = await screen.findByRole('button', { name: 'Save changes' });
    expect(saveButton).toBeDisabled(); // nothing changed yet
    await user.type(screen.getByLabelText('UPI ID (optional)'), 'asha@okicici');
    await user.click(saveButton);

    await waitFor(() =>
      expect(authApi.updateProfile).toHaveBeenCalledWith(
        expect.objectContaining({ upiId: 'asha@okicici' }),
      ),
    );
    expect(await screen.findByText('Profile saved')).toBeInTheDocument();
  });

  it('shows a server validation error on the field it belongs to', async () => {
    authApi.getMe.mockResolvedValue({ user: asha });
    authApi.updateProfile.mockRejectedValue(
      Object.assign(apiError(400, 'VALIDATION_ERROR', 'Request validation failed'), {
        details: [{ path: 'body.upiId', message: 'Enter a valid UPI ID, like name@bank' }],
      }),
    );
    const user = userEvent.setup();
    renderApp('/profile');

    await user.type(await screen.findByLabelText('UPI ID (optional)'), 'asha@okicici');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Enter a valid UPI ID, like name@bank')).toBeInTheDocument();
    expect(screen.queryByText('Request validation failed')).not.toBeInTheDocument();
  });
});
