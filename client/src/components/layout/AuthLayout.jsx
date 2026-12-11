import { Outlet } from 'react-router';
import { BadgeCheck, QrCode, ReceiptText, Sparkles } from 'lucide-react';
import { Logo } from './Logo.jsx';

const HIGHLIGHTS = [
  {
    icon: BadgeCheck,
    title: 'Verified payments',
    text: 'Money only counts once the person who received it confirms.',
  },
  {
    icon: Sparkles,
    title: 'Provably the fewest payments',
    text: 'Checks every way to settle the group, not just a quick guess.',
  },
  {
    icon: ReceiptText,
    title: 'Split the bill item by item',
    text: 'GST and service charge shared by what each person ordered.',
  },
  {
    icon: QrCode,
    title: 'Scan-to-pay UPI',
    text: 'A QR code with the payee and amount already filled in.',
  },
];

/** A static preview of the product: tangled debts collapsing into a short plan. */
function PreviewCard() {
  return (
    <div
      className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between text-xs text-brand-100/80">
        <span>Goa trip · 6 people</span>
        <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-semibold text-emerald-200">
          13 debts → 5 payments
        </span>
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {[
          ['Farhan', 'Asha', '₹4,600', true],
          ['Gauri', 'Asha', '₹4,100', true],
          ['Esha', 'Bilal', '₹2,100', false],
        ].map(([from, to, amount, confirmed]) => (
          <li
            key={from}
            className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-2"
          >
            <span>
              {from} <span className="text-brand-200">→</span> {to}
            </span>
            <span className="flex items-center gap-2 tabular-nums">
              {amount}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  confirmed
                    ? 'bg-emerald-400/20 text-emerald-200'
                    : 'bg-amber-300/20 text-amber-100'
                }`}
              >
                {confirmed ? 'Confirmed' : 'Pending'}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AuthLayout() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="hero-panel !rounded-none hidden flex-col justify-between gap-10 p-10 lg:flex xl:p-14">
        <div className="relative">
          <Logo inverted />
        </div>
        <div className="relative max-w-lg">
          <h1 className="text-4xl font-bold leading-tight tracking-tight xl:text-5xl">
            Shared expenses,
            <br />
            <span className="bg-gradient-to-r from-brand-200 to-emerald-200 bg-clip-text text-transparent">
              settled fairly.
            </span>
          </h1>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                  <Icon className="h-4.5 w-4.5 text-brand-200" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="block text-sm text-brand-100/75">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative max-w-md">
          <PreviewCard />
          <p className="mt-6 text-sm text-brand-200/80">
            For trips, flatmates and every group in between.
          </p>
        </div>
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
