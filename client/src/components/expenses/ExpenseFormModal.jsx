import { useMemo } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { useSaveExpense } from '../../hooks/useExpenses.js';
import { CATEGORIES } from '../../lib/categories.js';
import { todayInputValue, toDateInputValue } from '../../lib/dates.js';
import { basisPointsToPercentInput, paiseToRupeesInput, rupeesToPaise } from '../../lib/money.js';
import { computeSplit } from '../../lib/splits.js';
import { rupeeAmountField } from '../../lib/validation.js';
import { showRequestError } from '../../lib/formErrors.js';
import { Modal } from '../ui/Modal.jsx';
import { Input, Select } from '../ui/Field.jsx';
import { Button } from '../ui/Button.jsx';
import { SplitEditor } from './SplitEditor.jsx';

const expenseFormSchema = z.object({
  description: z.string().trim().min(1, 'What was this for?').max(100, 'At most 100 characters'),
  amount: rupeeAmountField,
  paidBy: z.string().min(1, 'Choose who paid'),
  date: z.string().min(1, 'Pick a date'),
  category: z.string(),
  splitType: z.enum(['equal', 'exact', 'percentage', 'shares']),
  rows: z.array(z.object({ userId: z.string(), included: z.boolean(), value: z.string() })),
});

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
    };
  }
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
  const [amount, splitType, rows] = useWatch({ control, name: ['amount', 'splitType', 'rows'] });

  // Recomputed on every keystroke; it's a few arithmetic operations per member.
  const preview = computeSplit({ amountPaise: rupeesToPaise(amount), splitType, rows });

  function changeSplitType(type) {
    setValue('splitType', type);
    // A value means different things per type (₹, %, shares), so start each type fresh.
    fields.forEach((_, index) => setValue(`rows.${index}.value`, defaultRowValue(type)));
  }

  async function onSubmit(values) {
    const amountPaise = rupeesToPaise(values.amount);
    const split = computeSplit({ amountPaise, splitType: values.splitType, rows: values.rows });
    if (split.error) return; // already shown under the split editor

    const body = {
      description: values.description,
      amountPaise,
      paidBy: values.paidBy,
      splitType: values.splitType,
      participants: split.participants,
      category: values.category,
      date: values.date,
    };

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
          <Input
            label="Amount (₹)"
            inputMode="decimal"
            placeholder="0.00"
            error={errors.amount?.message}
            {...register('amount')}
          />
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
      </form>
    </Modal>
  );
}
