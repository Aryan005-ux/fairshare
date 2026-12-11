import { useMemo } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { useSaveExpense } from '../../hooks/useExpenses.js';
import { CATEGORIES } from '../../lib/categories.js';
import { todayInputValue, toDateInputValue } from '../../lib/dates.js';
import {
  basisPointsToPercentInput,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../../lib/money.js';
import { computeItemizedSplit, computeSplit } from '../../lib/splits.js';
import { rupeeAmountField } from '../../lib/validation.js';
import { showRequestError } from '../../lib/formErrors.js';
import { Modal } from '../ui/Modal.jsx';
import { Input, Select } from '../ui/Field.jsx';
import { Button } from '../ui/Button.jsx';
import { SplitEditor } from './SplitEditor.jsx';
import { ItemizedEditor } from './ItemizedEditor.jsx';

const expenseFormSchema = z
  .object({
    description: z.string().trim().min(1, 'What was this for?').max(100, 'At most 100 characters'),
    amount: z.string(),
    paidBy: z.string().min(1, 'Choose who paid'),
    date: z.string().min(1, 'Pick a date'),
    category: z.string(),
    splitType: z.enum(['equal', 'exact', 'percentage', 'shares', 'itemized']),
    rows: z.array(z.object({ userId: z.string(), included: z.boolean(), value: z.string() })),
    // Itemised bills only; checked by computeItemizedSplit, which also shows what's wrong.
    items: z.array(
      z.object({ name: z.string(), amount: z.string(), sharedBy: z.array(z.string()) }),
    ),
    tax: z.string(),
    service: z.string(),
  })
  .superRefine((values, ctx) => {
    // An itemised bill's total comes from its lines, so the amount field isn't used.
    if (values.splitType === 'itemized') return;
    const amount = rupeeAmountField.safeParse(values.amount);
    if (!amount.success) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: amount.error.issues[0].message });
    }
  });

const blankItem = (members) => ({ name: '', amount: '', sharedBy: members.map((m) => m._id) });

const defaultRowValue = (splitType) => (splitType === 'shares' ? '1' : '');

/** Turns a stored split value back into what the user originally typed. */
function rowValueFromSplit(splitType, value) {
  if (splitType === 'exact') return paiseToRupeesInput(value);
  if (splitType === 'percentage') return basisPointsToPercentInput(value);
  if (splitType === 'shares') return String(value);
  return '';
}

function buildDefaultValues(expense, members, currentUserId) {
  if (!expense) {
    return {
      description: '',
      amount: '',
      paidBy: currentUserId,
      date: todayInputValue(),
      category: 'other',
      splitType: 'equal',
      rows: members.map((m) => ({ userId: m._id, included: true, value: '' })),
      items: [blankItem(members)],
      tax: '',
      service: '',
    };
  }
  const itemized = expense.splitType === 'itemized';
  const splitByUser = new Map(expense.splits.map((s) => [s.user._id, s]));
  return {
    description: expense.description,
    amount: paiseToRupeesInput(expense.amountPaise),
    paidBy: expense.paidBy._id,
    date: toDateInputValue(expense.date),
    category: expense.category,
    splitType: expense.splitType,
    rows: members.map((m) => {
      const split = splitByUser.get(m._id);
      return {
        userId: m._id,
        included: Boolean(split),
        value: split
          ? rowValueFromSplit(expense.splitType, split.value)
          : defaultRowValue(expense.splitType),
      };
    }),
    items: itemized
      ? expense.items.map((item) => ({
          name: item.name,
          amount: paiseToRupeesInput(item.amountPaise),
          sharedBy: item.sharedBy.map(String),
        }))
      : [blankItem(members)],
    tax: itemized && expense.taxPaise ? paiseToRupeesInput(expense.taxPaise) : '',
    service: itemized && expense.servicePaise ? paiseToRupeesInput(expense.servicePaise) : '',
  };
}

export function ExpenseFormModal({ group, members, currentUser, expense, onClose }) {
  const isEditing = Boolean(expense);
  const saveExpense = useSaveExpense(group._id);
  const membersById = useMemo(() => new Map(members.map((m) => [m._id, m])), [members]);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: buildDefaultValues(expense, members, currentUser._id),
  });
  const { fields } = useFieldArray({ control, name: 'rows' });
  const itemFields = useFieldArray({ control, name: 'items' });
  const [amount, splitType, rows, items, tax, service] = useWatch({
    control,
    name: ['amount', 'splitType', 'rows', 'items', 'tax', 'service'],
  });
  const itemized = splitType === 'itemized';

  // Recomputed on every keystroke; it's a few arithmetic operations per member.
  const preview = itemized
    ? computeItemizedSplit({ items, tax, service })
    : computeSplit({ amountPaise: rupeesToPaise(amount), splitType, rows });

  function changeSplitType(type) {
    setValue('splitType', type);
    // A value means different things per type (₹, %, shares), so start each type fresh.
    fields.forEach((_, index) => setValue(`rows.${index}.value`, defaultRowValue(type)));
  }

  async function onSubmit(values) {
    const common = {
      description: values.description,
      paidBy: values.paidBy,
      splitType: values.splitType,
      category: values.category,
      date: values.date,
    };
    let body;
    if (values.splitType === 'itemized') {
      const bill = computeItemizedSplit(values);
      if (bill.error) return; // already shown under the bill
      body = { ...common, amountPaise: bill.totalPaise, ...bill.payload };
    } else {
      const amountPaise = rupeesToPaise(values.amount);
      const split = computeSplit({ amountPaise, splitType: values.splitType, rows: values.rows });
      if (split.error) return; // already shown under the split editor
      body = { ...common, amountPaise, participants: split.participants };
    }

    try {
      await saveExpense.mutateAsync({ expenseId: expense?._id, body });
      toast.success(isEditing ? 'Expense updated' : 'Expense added');
      onClose();
    } catch (error) {
      showRequestError(error, setError, ['description', 'paidBy', 'date', 'category']);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={isEditing ? 'Edit expense' : 'Add an expense'}
      description={group.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="expense-form"
            loading={isSubmitting}
            disabled={Boolean(preview.error)}
          >
            {isEditing ? 'Save changes' : 'Add expense'}
          </Button>
        </>
      }
    >
      <form id="expense-form" onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Description"
              placeholder="Dinner at the beach shack"
              data-autofocus
              error={errors.description?.message}
              {...register('description')}
            />
          </div>
          {itemized ? (
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-slate-700">Total</p>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 ring-1 ring-slate-200 ring-inset">
                {formatINR(preview.totalPaise)}
              </p>
            </div>
          ) : (
            <Input
              label="Amount (₹)"
              inputMode="decimal"
              placeholder="0.00"
              error={errors.amount?.message}
              {...register('amount')}
            />
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Paid by" error={errors.paidBy?.message} {...register('paidBy')}>
            {members.map((member) => (
              <option key={member._id} value={member._id}>
                {member._id === currentUser._id ? 'You' : member.name}
              </option>
            ))}
          </Select>
          <Input label="Date" type="date" error={errors.date?.message} {...register('date')} />
          <Select label="Category" {...register('category')}>
            {CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </Select>
        </div>

        <SplitEditor
          splitType={splitType}
          onSplitTypeChange={changeSplitType}
          fields={fields}
          register={register}
          rowsIncluded={rows.map((row) => row.included)}
          membersById={membersById}
          currentUserId={currentUser._id}
          preview={preview}
        />
        {itemized && (
          <ItemizedEditor
            fields={itemFields.fields}
            append={itemFields.append}
            remove={itemFields.remove}
            items={items}
            register={register}
            setValue={setValue}
            members={members}
            currentUserId={currentUser._id}
            preview={preview}
          />
        )}
      </form>
    </Modal>
  );
}
