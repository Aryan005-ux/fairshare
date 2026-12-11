import { useId } from 'react';

const CONTROL =
  'block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs ' +
  'ring-1 ring-slate-200 ring-inset placeholder:text-slate-400 hover:ring-slate-300 ' +
  'focus:ring-2 focus:ring-brand-600 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500';
const CONTROL_ERROR = 'ring-red-400 focus:ring-red-500';

/**
 * Label + control + hint/error, wired up for screen readers
 * (aria-invalid and aria-describedby point at the message).
 */
function FieldShell({ id, label, hint, error, children }) {
  const messageId = `${id}-message`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
        </label>
      )}
      {children({
        'aria-invalid': Boolean(error),
        'aria-describedby': error || hint ? messageId : undefined,
      })}
      {(error || hint) && (
        <p id={messageId} className={`text-xs ${error ? 'text-red-600' : 'text-slate-500'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

// React 19 passes `ref` as a normal prop, so react-hook-form's register() works without forwardRef.
export function Input({ label, hint, error, id, className = '', ...props }) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error}>
      {(aria) => (
        <input
          id={inputId}
          className={`${CONTROL} ${error ? CONTROL_ERROR : ''} ${className}`}
          {...aria}
          {...props}
        />
      )}
    </FieldShell>
  );
}

export function Select({ label, hint, error, id, className = '', children, ...props }) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  return (
    <FieldShell id={selectId} label={label} hint={hint} error={error}>
      {(aria) => (
        <select
          id={selectId}
          className={`${CONTROL} pr-8 ${error ? CONTROL_ERROR : ''} ${className}`}
          {...aria}
          {...props}
        >
          {children}
        </select>
      )}
    </FieldShell>
  );
}
