import { render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { createQueryClient } from '../lib/queryClient.js';
import { AuthProvider } from '../context/AuthProvider.jsx';
import { routes } from '../routes.jsx';

/**
 * Renders the real app (providers + route table) in memory at `path`.
 * Tests mock ../api/endpoints.js, so nothing here talks to a server.
 */
export function renderApp(path) {
  const queryClient = createQueryClient();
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
  const queryClient = createQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      {ui}
      <Toaster />
    </QueryClientProvider>,
  );
  return { queryClient };
}
