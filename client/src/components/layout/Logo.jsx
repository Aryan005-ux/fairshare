import { Scale } from 'lucide-react';

export function Logo({ inverted = false }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-lg ${
          inverted
            ? 'bg-white/15 text-white ring-1 ring-white/20'
            : 'bg-gradient-to-br from-brand-400 to-brand-700 text-white shadow-sm shadow-brand-700/30'
        }`}
      >
        <Scale className="h-4.5 w-4.5" aria-hidden="true" />
      </span>
      <span className={`text-[1.05rem] ${inverted ? 'text-white' : 'text-slate-900'}`}>
        Fair<span className={inverted ? 'text-brand-200' : 'text-brand-600'}>Share</span>
      </span>
    </span>
  );
}
