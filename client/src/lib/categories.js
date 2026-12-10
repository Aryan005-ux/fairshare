import {
  BedDouble,
  Car,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Ticket,
  Utensils,
  Zap,
} from 'lucide-react';

/** Display metadata for the server's expense categories (same values as the API enum). */
export const CATEGORIES = [
  { value: 'food', label: 'Food & drinks', icon: Utensils, tint: 'bg-orange-100 text-orange-700' },
  { value: 'groceries', label: 'Groceries', icon: ShoppingCart, tint: 'bg-lime-100 text-lime-700' },
  { value: 'transport', label: 'Transport', icon: Car, tint: 'bg-sky-100 text-sky-700' },
  {
    value: 'accommodation',
    label: 'Accommodation',
    icon: BedDouble,
    tint: 'bg-violet-100 text-violet-700',
  },
  {
    value: 'entertainment',
    label: 'Entertainment',
    icon: Ticket,
    tint: 'bg-pink-100 text-pink-700',
  },
  { value: 'shopping', label: 'Shopping', icon: ShoppingBag, tint: 'bg-amber-100 text-amber-700' },
  {
    value: 'utilities',
    label: 'Bills & utilities',
    icon: Zap,
    tint: 'bg-yellow-100 text-yellow-700',
  },
  { value: 'other', label: 'Other', icon: Receipt, tint: 'bg-slate-100 text-slate-700' },
];

const byValue = new Map(CATEGORIES.map((c) => [c.value, c]));

export const getCategory = (value) => byValue.get(value) ?? byValue.get('other');
