import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { defaultScheduler, notifyManager } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { authApi, dashboardApi, groupsApi } from '../../api/endpoints.js';
import { ApiRequestError } from '../../api/client.js';
import { renderApp } from '../../test/renderApp.jsx';
import { testUser, unauthorized } from '../../test/apiMocks.js';

vi.mock('../../api/endpoints.js', () => ({
  authApi: {
    getMe: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  },
  groupsApi: { list: vi.fn(), get: vi.fn() },
  dashboardApi: { summary: vi.fn() },
  expensesApi: {},
  settlementsApi: {},
}));

beforeEach(() => {
  vi.resetAllMocks();
  groupsApi.list.mockResolvedValue({ groups: [] });
  dashboardApi.summary.mockResolvedValue({
    totals: { youAreOwedPaise: 0, youOwePaise: 0, netPaise: 0 },
    groupCount: 0,
    recentActivity: [],
  });
});

describe('route guards', () => {
  it('sends a logged-out visitor to the login page', async () => {
    authApi.getMe.mockRejectedValue(unauthorized());
    const { router } = renderApp('/profile');

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('returns the user to the page they wanted after logging in', async () => {
    authApi.getMe.mockRejectedValue(unauthorized());
    authApi.login.mockResolvedValue({ user: testUser });
    const user = userEvent.setup();
    const { router } = renderApp('/profile');

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct-horse');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/profile');
    expect(authApi.login).toHaveBeenCalledWith({
      email: 'asha@example.com',
      password: 'correct-horse',
    });
  });

  describe('right after logging in or registering', () => {
    // TanStack Query tells React about cache changes on a later tick. Slowing that down a
    // little makes the old race happen on every run: the page navigated away before the
    // route guard knew about the new user, so it bounced through /login (BUG-008).
    beforeEach(() => notifyManager.setScheduler((callback) => setTimeout(callback, 20)));
    afterEach(() => notifyManager.setScheduler(defaultScheduler));

    /** Every path the router visits from now on. */
    function recordPaths(router) {
      const paths = [];
      router.subscribe((state) => paths.push(state.location.pathname));
      return paths;
    }

    it('goes straight to the page the user wanted, without passing back through /login', async () => {
      authApi.getMe.mockRejectedValue(unauthorized());
      authApi.login.mockResolvedValue({ user: testUser });
      const user = userEvent.setup();
      const { router } = renderApp('/profile');

      await user.type(await screen.findByLabelText('Email'), 'asha@example.com');
      await user.type(screen.getByLabelText('Password'), 'correct-horse');
      const paths = recordPaths(router);
      await user.click(screen.getByRole('button', { name: 'Log in' }));

      expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument();
      expect(paths).toEqual(['/profile']);
    });

    it('goes straight to the dashboard after registering', async () => {
      authApi.getMe.mockRejectedValue(unauthorized());
      authApi.register.mockResolvedValue({ user: testUser });
      const user = userEvent.setup();
      const { router } = renderApp('/register');

      await user.type(await screen.findByLabelText('Name'), 'Asha Rao');
      await user.type(screen.getByLabelText('Email'), 'asha@example.com');
      await user.type(screen.getByLabelText('Password'), 'correct-horse');
      const paths = recordPaths(router);
      await user.click(screen.getByRole('button', { name: 'Create account' }));

      expect(await screen.findByRole('heading', { name: 'Hi, Asha' })).toBeInTheDocument();
      expect(paths).toEqual(['/']);
    });
  });

  it('sends a logged-in user away from the login page to the dashboard', async () => {
    authApi.getMe.mockResolvedValue({ user: testUser });
    const { router } = renderApp('/login');

    expect(await screen.findByRole('heading', { name: 'Hi, Asha' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('logs the user out and keeps them out', async () => {
    // Logged in on page load; after logout the server no longer accepts the cookie.
    authApi.getMe.mockResolvedValueOnce({ user: testUser }).mockRejectedValue(unauthorized());
    authApi.logout.mockResolvedValue(undefined);
    const user = userEvent.setup();
    const { router, queryClient } = renderApp('/');

    await screen.findByRole('heading', { name: 'Hi, Asha' });
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(queryClient.getQueryData(['groups'])).toBeUndefined(); // no data left for the next user
  });

  it('says the server is unreachable, instead of pretending the user is logged out', async () => {
    const unavailable = new ApiRequestError({
      status: 502,
      code: 'SERVER_UNAVAILABLE',
      message: "FairShare's server isn't responding right now. Please try again in a moment.",
    });
    authApi.getMe.mockRejectedValue(unavailable);
    const user = userEvent.setup();
    const { router } = renderApp('/');

    expect(
      await screen.findByRole('heading', { name: "Can't reach FairShare" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/server isn't responding/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Welcome back' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');

    // The server comes back: Try again picks up the existing session.
    authApi.getMe.mockResolvedValue({ user: testUser });
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Hi, Asha' })).toBeInTheDocument();
  });

  it("never shows the previous user's data to the next person after a session expires", async () => {
    authApi.getMe.mockResolvedValue({ user: testUser });
    groupsApi.list.mockResolvedValue({
      groups: [{ _id: 'g1', name: 'Asha’s Goa Trip', memberCount: 3, myNetPaise: 0 }],
    });
    const user = userEvent.setup();
    const { router } = renderApp('/');
    expect(await screen.findByText('Asha’s Goa Trip')).toBeInTheDocument();

    // Asha's session expires: the next request is rejected and the app shows the login page.
    groupsApi.get.mockRejectedValue(unauthorized());
    await router.navigate('/groups/g1');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();

    // Someone else logs in on the same tab.
    const bilal = { _id: 'u2', name: 'Bilal Khan', email: 'bilal@example.com', upiId: null };
    authApi.login.mockResolvedValue({ user: bilal });
    groupsApi.get.mockRejectedValue(
      new ApiRequestError({ status: 403, code: 'FORBIDDEN', message: 'Not a member' }),
    );
    groupsApi.list.mockResolvedValue({
      groups: [{ _id: 'g2', name: 'Bilal’s Office Lunch', memberCount: 4, myNetPaise: 0 }],
    });
    await user.type(screen.getByLabelText('Email'), 'bilal@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct-horse');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Group unavailable' })).toBeInTheDocument();

    await router.navigate('/');
    expect(await screen.findByText('Bilal’s Office Lunch')).toBeInTheDocument();
    expect(screen.queryByText('Asha’s Goa Trip')).not.toBeInTheDocument();
  });

  it('shows a not-found page for unknown URLs', async () => {
    authApi.getMe.mockResolvedValue({ user: testUser });
    renderApp('/no-such-page');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
