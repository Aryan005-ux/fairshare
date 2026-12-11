import { Plus, ReceiptText, Trash2 } from 'lucide-react';
import { formatINR, paiseToRupeesInput } from '../../lib/money.js';
import { Avatar } from '../ui/display.jsx';
import { Button } from '../ui/Button.jsx';

const firstName = (name) => name.split(' ')[0];

/** A rupee input with a ₹ prefix, styled to match the split editor. */
function RupeeInput({ label, className = '', ...props }) {
  return (
    <div
      className={`flex items-center rounded-md bg-white ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600 ${className}`}
    >
      <span className="pl-2 text-sm text-slate-400">₹</span>
      <input
        type="text"
        inputMode="decimal"
        placeholder="0.00"
        aria-label={label}
        className="w-full min-w-0 bg-transparent px-2 py-1.5 text-right text-sm tabular-nums outline-none"
        {...props}
      />
    </div>
  );
}

/** GST or service charge, with one-tap percentages of the item subtotal. */
function ExtraCharge({ label, name, percents, register, setValue, itemsPaise }) {
  const fill = (percent) =>
    setValue(name, paiseToRupeesInput(Math.round((itemsPaise * percent) / 100)), {
      shouldDirty: true,
    });
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <div className="flex gap-1">
          {percents.map((percent) => (
            <button
              key={percent}
              type="button"
              onClick={() => fill(percent)}
              disabled={itemsPaise === 0}
              aria-label={`${label}: ${percent}% of the items`}
              className="rounded-full px-2 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-brand-100 hover:bg-brand-50 disabled:opacity-40"
            >
              {percent}%
            </button>
          ))}
        </div>
      </div>
      <RupeeInput label={label} {...register(name)} />
    </div>
  );
}

/**
 * Splits a bill line by line: each item is shared by whoever had it, and GST and service
 * charge are spread in proportion to what each person ordered. The total comes from the bill.
 */
export function ItemizedEditor({
  fields,
  append,
  remove,
  items,
  register,
  setValue,
  members,
  currentUserId,
  preview,
}) {
  const everyone = members.map((m) => m._id);
  const nameOf = (id) => {
    if (id === currentUserId) return 'You';
    return firstName(members.find((m) => m._id === id)?.name ?? 'Former member');
  };

  function toggle(index, userId) {
    const current = items[index]?.sharedBy ?? [];
    const next = current.includes(userId)
      ? current.filter((id) => id !== userId)
      : [...current, userId];
    setValue(`items.${index}.sharedBy`, next, { shouldDirty: true });
  }

  return (
    <fieldset className="space-y-4">
      <legend className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <ReceiptText className="h-4 w-4 text-brand-600" aria-hidden="true" />
        Items on the bill
      </legend>

      <ol className="space-y-2.5">
        {fields.map((field, index) => {
          const sharedBy = items[index]?.sharedBy ?? [];
          const label = items[index]?.name.trim() || `item ${index + 1}`;
          return (
            <li key={field.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-center gap-2">
                <span className="w-5 text-center text-xs font-semibold text-slate-400">
                  {index + 1}
                </span>
                <input
                  type="text"
                  placeholder="Paneer tikka"
                  aria-label={`Item ${index + 1} name`}
                  className="min-w-0 flex-1 rounded-md bg-white px-2 py-1.5 text-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand-600"
                  {...register(`items.${index}.name`)}
                />
                <RupeeInput
                  label={`Item ${index + 1} price`}
                  className="w-28"
                  {...register(`items.${index}.amount`)}
                />
                <button
                  type="button"
                  onClick={() => remove(index)}
                  disabled={fields.length === 1}
                  aria-label={`Remove item ${index + 1}`}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-red-600 disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div
                role="group"
                aria-label={`Who had ${label}`}
                className="mt-2 flex flex-wrap items-center gap-1.5 pl-7"
              >
                {members.map((member) => {
                  const on = sharedBy.includes(member._id);
                  return (
                    <button
                      key={member._id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(index, member._id)}
                      className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 text-xs font-medium transition-colors ${
                        on
                          ? 'bg-brand-600 text-white shadow-sm'
                          : 'bg-white text-slate-500 ring-1 ring-slate-200 hover:text-slate-800'
                      }`}
                    >
                      <Avatar name={member.name} size="xs" />
                      {nameOf(member._id)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    setValue(
                      `items.${index}.sharedBy`,
                      sharedBy.length === everyone.length ? [] : everyone,
                      { shouldDirty: true },
                    )
                  }
                  className="px-1 text-xs font-medium text-brand-700 hover:underline"
                >
                  {sharedBy.length === everyone.length ? 'Clear' : 'Everyone'}
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      <Button
        variant="secondary"
        size="sm"
        onClick={() => append({ name: '', amount: '', sharedBy: everyone })}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add item
      </Button>

      <div className="grid gap-4 sm:grid-cols-2">
        <ExtraCharge
          label="GST"
          name="tax"
          percents={[5, 18]}
          register={register}
          setValue={setValue}
          itemsPaise={preview.itemsPaise}
        />
        <ExtraCharge
          label="Service charge"
          name="service"
          percents={[5, 10]}
          register={register}
          setValue={setValue}
          itemsPaise={preview.itemsPaise}
        />
      </div>

      <div className="rounded-xl border border-slate-200">
        <dl className="space-y-1 border-b border-dashed border-slate-200 px-4 py-3 text-sm">
          {[
            ['Items', preview.itemsPaise],
            ['GST', preview.taxPaise],
            ['Service charge', preview.servicePaise],
          ].map(([label, paise]) => (
            <div key={label} className="flex justify-between text-slate-500">
              <dt>{label}</dt>
              <dd className="tabular-nums">{formatINR(paise)}</dd>
            </div>
          ))}
          <div className="flex justify-between pt-1 font-semibold text-slate-900">
            <dt>Bill total</dt>
            <dd className="tabular-nums" data-testid="bill-total">
              {formatINR(preview.totalPaise)}
            </dd>
          </div>
        </dl>
        {!preview.error && (
          <ul className="divide-y divide-slate-100" aria-label="Each person's share">
            {Object.entries(preview.amounts).map(([userId, paise]) => {
              const subtotal = preview.subtotals[userId];
              const name = nameOf(userId);
              return (
                <li key={userId} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <Avatar name={members.find((m) => m._id === userId)?.name ?? name} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-slate-800">{name}</span>
                  <span className="hidden text-xs text-slate-400 sm:inline">
                    {formatINR(subtotal)} + {formatINR(paise - subtotal)} tax &amp; service
                  </span>
                  <span
                    className="w-24 text-right font-semibold tabular-nums text-slate-900"
                    aria-label={`${name} share`}
                  >
                    {formatINR(paise)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p role="status" className={`text-sm ${preview.error ? 'text-red-600' : 'text-emerald-700'}`}>
        {preview.error ?? preview.status ?? ''}
      </p>
    </fieldset>
  );
}
