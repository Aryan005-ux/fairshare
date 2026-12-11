const BASE =
  'inline-flex items-center justify-center rounded-xl font-semibold transition-all active:scale-[0.98] ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60';

const VARIANTS = {
  primary:
    'bg-gradient-to-b from-brand-500 to-brand-700 text-white shadow-sm shadow-brand-700/30 ' +
    'hover:from-brand-600 hover:to-brand-800 focus-visible:outline-brand-600',
  secondary:
    'bg-white text-slate-700 shadow-xs ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:ring-slate-300 focus-visible:outline-brand-600',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700 focus-visible:outline-red-600',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-brand-600',
};

const SIZES = {
  sm: 'h-8 gap-1.5 px-3 text-sm',
  md: 'h-10 gap-2 px-4 text-sm',
  lg: 'h-11 gap-2 px-5 text-sm',
  icon: 'h-8 w-8',
};

/** Shared by <Button> and links that should look like buttons. */
export function buttonClasses({ variant = 'primary', size = 'md', className = '' } = {}) {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
}
