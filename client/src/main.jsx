import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { createQueryClient } from './lib/queryClient.js';
import { AuthProvider } from './context/AuthProvider.jsx';
import { routes } from './routes.jsx';
import './index.css';

const queryClient = createQueryClient();
const router = createBrowserRouter(routes);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);

// Toasts get their own root outside #root: an open dialog makes #root inert, and error
// toasts shown while a dialog is open must still be visible and announced.
createRoot(document.getElementById('toasts')).render(
  <Toaster position="top-center" toastOptions={{ className: 'text-sm', duration: 3500 }} />,
);
