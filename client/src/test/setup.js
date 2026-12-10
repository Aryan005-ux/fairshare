import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import toast from 'react-hot-toast';

// Unmount rendered components and drop any toasts between tests so they don't leak into each other.
afterEach(() => {
  cleanup();
  toast.remove();
});
