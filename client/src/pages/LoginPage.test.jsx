import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiRequestError } from '../api/client.js';
import { authApi } from '../api/endpoints.js';
import { renderApp } from '../test/renderApp.jsx';
import { unauthorized } from '../test/apiMocks.js';

vi.mock('../api/endpoints.js', () => ({
  authApi: {
    getMe: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  },
  groupsApi: {},
  dashboardApi: {},
  expensesApi: {},
  settlementsApi: {},
}));

beforeEach(() => {
  vi.resetAllMocks();
  authApi.getMe.mockRejectedValue(unauthorized());
});

describe('LoginPage', () => {
  it('shows field errors and does not call the API when the form is empty', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(await screen.findByRole('button', { name: 'Log in' }));

    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it('rejects a malformed email before sending anything', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'whatever');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it("shows the server's message when the credentials are wrong", async () => {
    authApi.login.mockRejectedValue(
      new ApiRequestError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect email or password',
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByText('Incorrect email or password')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });
});
