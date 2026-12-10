import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App.jsx';

// Smoke test: proves the Vitest + jsdom + React Testing Library setup works.
describe('App', () => {
  it('renders the product name', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'FairShare' })).toBeInTheDocument();
  });
});
