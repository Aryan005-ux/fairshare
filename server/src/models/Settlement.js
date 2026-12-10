import mongoose from 'mongoose';
import { MAX_AMOUNT_PAISE } from '../config/constants.js';
import { utcToday } from '../utils/dates.js';

const { ObjectId } = mongoose.Schema.Types;

/** A record that `from` paid `to` back outside the app (cash, UPI, bank transfer). */
const settlementSchema = new mongoose.Schema(
  {
    group: { type: ObjectId, ref: 'Group', required: true },
    from: { type: ObjectId, ref: 'User', required: true },
    to: {
      type: ObjectId,
      ref: 'User',
      required: true,
      validate: {
        validator(to) {
          return String(to) !== String(this.from);
        },
        message: 'A person cannot pay themselves',
      },
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_AMOUNT_PAISE,
      validate: { validator: Number.isInteger, message: 'amountPaise must be a whole number' },
    },
    note: { type: String, trim: true, maxlength: 120, default: '' },
    date: { type: Date, required: true, default: () => utcToday() }, // calendar day, midnight UTC
    createdBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, versionKey: false },
);

settlementSchema.index({ group: 1, date: -1, _id: -1 });

export const Settlement = mongoose.model('Settlement', settlementSchema);
