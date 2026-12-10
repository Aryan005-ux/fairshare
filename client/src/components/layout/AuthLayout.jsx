import { Outlet } from 'react-router';
import { CircleCheck } from 'lucide-react';
import { Logo } from './Logo.jsx';

const HIGHLIGHTS = [
  'Split equally, by exact amounts, percentages or shares',
  'Balances that always add up, to the paisa',
  'Settle a whole group in the fewest payments',
  'One-tap UPI links with the amount filled in',
];

export function AuthLayout() {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-gradient-to-br from-brand-700 to-teal-900 p-10 text-white lg:flex">
        <Logo inverted />
        <div>
          <h1 className="text-3xl font-semibold leading-tight">
            Shared expenses,
            <br />
            settled fairly.
          </h1>
          <ul className="mt-8 space-y-3">
            {HIGHLIGHTS.map((text) => (
              <li key={text} className="flex items-start gap-3 text-teal-50">
                <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-300" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-teal-200">For trips, flatmates and every group in between.</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
