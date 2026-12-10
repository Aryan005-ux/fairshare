import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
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

  it('shows a not-found page for unknown URLs', async () => {
    authApi.getMe.mockResolvedValue({ user: testUser });
    renderApp('/no-such-page');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
