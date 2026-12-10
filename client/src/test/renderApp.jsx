import { render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { createQueryClient } from '../lib/queryClient.js';
import { AuthProvider } from '../context/AuthProvider.jsx';
import { routes } from '../routes.jsx';

/** The app's real query client, but retrying temporary failures immediately to keep tests fast. */
function createTestQueryClient() {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 },
  });
  return queryClient;
}

/**
 * Renders the real app (providers + route table) in memory at `path`.
 * Tests mock ../api/endpoints.js, so nothing here talks to a server.
 */
export function renderApp(path) {
  const queryClient = createTestQueryClient();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
      <Toaster />
    </QueryClientProvider>,
  );
  return { router, queryClient };
}

/** Renders a single component with the providers it needs (query client and toasts). */
export function renderWithProviders(ui) {
  const queryClient = createTestQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      {ui}
      <Toaster />
    </QueryClientProvider>,
  );
  return { queryClient };
}
