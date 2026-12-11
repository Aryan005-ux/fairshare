import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettleMap } from './SettleMap.jsx';
import { asha, bilal, chitra, unsettledBalances } from '../../test/apiMocks.js';

// Bilal paid for everyone, and Asha separately owes Chitra: three pairwise debts...
const pairwiseDebts = [
  { from: asha, to: bilal, amountPaise: 60000 },
  { from: chitra, to: bilal, amountPaise: 100000 },
  { from: asha, to: chitra, amountPaise: 40000 },
];

const renderMap = (props = {}) =>
  render(
    <SettleMap
      balances={unsettledBalances.balances}
      pairwiseDebts={pairwiseDebts}
      suggestedPayments={unsettledBalances.suggestedPayments}
      currentUserId={asha._id}
      {...props}
    />,
  );

/** Pretends the user has (or hasn't) asked their OS for reduced motion. */
const setReducedMotion = (reduce) =>
  vi.stubGlobal('matchMedia', (query) => ({
    matches: reduce && query.includes('reduce'),
    addEventListener() {},
    removeEventListener() {},
  }));

beforeEach(() => setReducedMotion(true));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('SettleMap', () => {
  it('first shows the tangle, then collapses it into the plan', () => {
    vi.useFakeTimers();
    setReducedMotion(false);
    renderMap();

    expect(screen.getAllByTestId('settle-edge')).toHaveLength(3);
    act(() => vi.advanceTimersByTime(1600));
    expect(screen.getAllByTestId('settle-edge')).toHaveLength(2);
  });

  it("goes straight to FairShare's plan for reduced motion, and shows the tangle on request", async () => {
    const user = userEvent.setup();
    renderMap();

    // ...which FairShare settles in two payments.
    expect(
      screen.getByRole('img', { name: "FairShare's plan: 2 payments settle everyone." }),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('settle-edge')).toHaveLength(2);
    expect(screen.getByText('You')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Who owes whom (3)' }));
    expect(
      screen.getByRole('img', { name: 'Before simplifying: 3 debts between pairs of people.' }),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('settle-edge')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Who owes whom (3)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('keeps the view the user picked instead of collapsing it', async () => {
    setReducedMotion(false);
    const user = userEvent.setup();
    renderMap();

    await user.click(screen.getByRole('button', { name: 'Who owes whom (3)' }));
    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect(screen.getAllByTestId('settle-edge')).toHaveLength(3);
  });

  it('labels each payment with its amount and everyone with their balance', () => {
    renderMap();
    expect(screen.getAllByText('₹1,000')).toHaveLength(2);
    expect(screen.getByText('+₹2,000')).toBeInTheDocument();
  });

  it('is hidden when nobody owes anything', () => {
    const { container } = renderMap({ pairwiseDebts: [], suggestedPayments: [] });
    expect(container).toBeEmptyDOMElement();
  });
});
