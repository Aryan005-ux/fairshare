import { Scale } from 'lucide-react';

export function Logo({ inverted = false }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-lg ${
          inverted ? 'bg-white/15 text-white' : 'bg-brand-600 text-white'
        }`}
      >
        <Scale className="h-4.5 w-4.5" aria-hidden="true" />
      </span>
      <span className={inverted ? 'text-white' : 'text-slate-900'}>FairShare</span>
    </span>
  );
}
