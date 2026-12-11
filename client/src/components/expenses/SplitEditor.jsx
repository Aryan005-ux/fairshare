import { formatINR } from '../../lib/money.js';
import { SPLIT_TYPE_OPTIONS } from '../../lib/splits.js';
import { Avatar } from '../ui/display.jsx';

const VALUE_INPUT = {
  exact: { placeholder: '0.00', prefix: '₹', inputMode: 'decimal', label: 'amount' },
  percentage: { placeholder: '0', suffix: '%', inputMode: 'decimal', label: 'percentage' },
  shares: { placeholder: '1', suffix: 'shares', inputMode: 'numeric', label: 'shares' },
};

/**
 * Who shares the expense and how. Each row has a checkbox (included or not) and, except for
 * equal splits, a value. The right-hand column previews each person's exact share as you type.
 *
 * @param {object} props
 * @param {string} props.splitType
 * @param {(type: string) => void} props.onSplitTypeChange
 * @param {{ userId: string }[]} props.fields          rows from useFieldArray
 * @param {Function} props.register                   react-hook-form register
 * @param {boolean[]} props.rowsIncluded              live "included" state of each row
 * @param {Map<string, object>} props.membersById
 * @param {string} props.currentUserId
 * @param {{ amounts: object, error: string|null, status: string|null }} props.preview
 */
export function SplitEditor({
  splitType,
  onSplitTypeChange,
  fields,
  register,
  membersById,
  currentUserId,
  preview,
  rowsIncluded,
}) {
  const input = VALUE_INPUT[splitType];

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-slate-700">Split</legend>

      <div
        role="radiogroup"
        aria-label="Split type"
        className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 sm:grid-cols-5"
      >
        {SPLIT_TYPE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={splitType === option.value}
            onClick={() => onSplitTypeChange(option.value)}
            className={`rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${
              splitType === option.value
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {/* An itemised bill is edited by ItemizedEditor; only the type picker shows here. */}
      {splitType !== 'itemized' && (
        <>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {fields.map((field, index) => {
              const member = membersById.get(field.userId);
              const name = member?.name ?? 'Unknown member';
              const included = rowsIncluded[index];
              const amount = preview.amounts[field.userId];
              return (
                <li key={field.id} className="flex items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    id={`split-include-${field.userId}`}
                    className="h-4 w-4 rounded border-slate-300 accent-brand-600"
                    {...register(`rows.${index}.included`)}
                  />
                  <label
                    htmlFor={`split-include-${field.userId}`}
                    className="flex min-w-0 flex-1 items-center gap-2 text-sm"
                  >
                    <Avatar name={name} size="sm" />
                    <span className={`truncate ${included ? 'text-slate-900' : 'text-slate-400'}`}>
                      {name}
                      {field.userId === currentUserId && ' (you)'}
                    </span>
                  </label>

                  {input && included && (
                    <div className="flex w-32 items-center rounded-md ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
                      {input.prefix && (
                        <span className="pl-2 text-sm text-slate-400">{input.prefix}</span>
                      )}
                      <input
                        type="text"
                        inputMode={input.inputMode}
                        placeholder={input.placeholder}
                        aria-label={`${name} ${input.label}`}
                        className="w-full min-w-0 bg-transparent px-2 py-1 text-right text-sm tabular-nums outline-none"
                        {...register(`rows.${index}.value`)}
                      />
                      {input.suffix && (
                        <span className="pr-2 text-xs text-slate-400">{input.suffix}</span>
                      )}
                    </div>
                  )}

                  <span
                    className="w-24 text-right text-sm tabular-nums text-slate-600"
                    aria-label={`${name} share`}
                  >
                    {included && amount !== undefined ? formatINR(amount) : '—'}
                  </span>
                </li>
              );
            })}
          </ul>

          <p
            role="status"
            className={`text-sm ${preview.error ? 'text-red-600' : 'text-emerald-700'}`}
          >
            {preview.error ?? preview.status ?? ''}
          </p>
        </>
      )}
    </fieldset>
  );
}
