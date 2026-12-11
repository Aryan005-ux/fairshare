import mongoose from 'mongoose';
import {
  EXPENSE_CATEGORIES,
  MAX_AMOUNT_PAISE,
  MAX_ITEM_NAME_LENGTH,
  SPLIT_TYPES,
} from '../config/constants.js';
import { utcToday } from '../utils/dates.js';

const { ObjectId } = mongoose.Schema.Types;

const integer = { validator: Number.isInteger, message: '{PATH} must be a whole number' };

/**
 * One row per participant. `amountPaise` is the resolved share (what they owe);
 * `value` keeps what the user typed (percentage in basis points, share count or exact amount)
 * so the edit form can show the original input. It is null for equal splits.
 */
const splitSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    amountPaise: { type: Number, required: true, min: 0, validate: integer },
    value: { type: Number, default: null },
  },
  { _id: false },
);

/** One line of an itemised bill, kept so the bill can be shown and edited later. */
const billItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: MAX_ITEM_NAME_LENGTH },
    amountPaise: { type: Number, required: true, min: 1, validate: integer },
    sharedBy: [{ type: ObjectId, ref: 'User' }],
  },
  { _id: false },
);

const expenseSchema = new mongoose.Schema(
  {
    group: { type: ObjectId, ref: 'Group', required: true },
    description: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_AMOUNT_PAISE,
      validate: integer,
    },
    paidBy: { type: ObjectId, ref: 'User', required: true },
    splitType: { type: String, enum: SPLIT_TYPES, required: true },
    splits: {
      type: [splitSchema],
      validate: [
        {
          validator: (splits) => splits.length > 0,
          message: 'An expense needs at least one participant',
        },
        {
          // Second line of defence behind splitCalculator: the stored splits must
          // always add up to the total, or every balance in the group would be wrong.
          validator(splits) {
            return splits.reduce((sum, s) => sum + s.amountPaise, 0) === this.amountPaise;
          },
          message: 'Splits must add up to the expense amount',
        },
      ],
    },
    // Itemised bills only (absent otherwise): the lines, GST and service charge as on the bill.
    items: { type: [billItemSchema], default: undefined },
    taxPaise: { type: Number, min: 0, validate: integer },
    servicePaise: { type: Number, min: 0, validate: integer },
    category: { type: String, enum: EXPENSE_CATEGORIES, default: 'other' },
    date: { type: Date, required: true, default: () => utcToday() }, // calendar day, midnight UTC
    createdBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, versionKey: false },
);

// Supports the paginated "expenses in this group, newest first" query and its category filter.
expenseSchema.index({ group: 1, date: -1, _id: -1 });

export const Expense = mongoose.model('Expense', expenseSchema);
