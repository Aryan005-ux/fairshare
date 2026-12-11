import { formatINR } from '../../lib/money.js';

const AVATAR_COLORS = [
  'bg-teal-100 text-teal-800',
  'bg-sky-100 text-sky-800',
  'bg-violet-100 text-violet-800',
  'bg-amber-100 text-amber-800',
  'bg-rose-100 text-rose-800',
  'bg-lime-100 text-lime-800',
];

/** Initials on a colour picked from the name, so each person keeps the same colour everywhere. */
export function Avatar({ name = '?', size = 'md' }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
  const hash = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const sizeClass = {
    xs: 'h-5 w-5 text-[9px]',
    sm: 'h-7 w-7 text-xs',
    md: 'h-9 w-9 text-sm',
  }[size];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${sizeClass} ${
        AVATAR_COLORS[hash % AVATAR_COLORS.length]
      }`}
    >
      {initials || '?'}
    </span>
  );
}

export function Badge({ children, tone = 'slate' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    brand: 'bg-brand-50 text-brand-700 ring-1 ring-brand-100',
    amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-100',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100',
    red: 'bg-red-50 text-red-700 ring-1 ring-red-100',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Card({ className = '', children }) {
  return (
    <div className={`rounded-2xl border border-slate-200/80 bg-white shadow-card ${className}`}>
      {children}
    </div>
  );
}

/** A balance in green (owed to you), red (you owe) or grey (settled). */
export function BalanceAmount({ paise, className = '' }) {
  const tone = paise > 0 ? 'text-owed' : paise < 0 ? 'text-owes' : 'text-slate-500';
  return (
    <span className={`font-semibold tabular-nums ${tone} ${className}`}>
      {formatINR(Math.abs(paise))}
    </span>
  );
}
