/** Business rules and limits, kept in one place so validators, models and services agree. */

// Money is stored as integer paise (₹1 = 100 paise) to avoid floating-point errors.
// ₹1 crore per expense is far above any realistic shared expense.
export const MAX_AMOUNT_PAISE = 1_000_000_000;

export const MAX_GROUP_MEMBERS = 50;

export const SPLIT_TYPES = Object.freeze(['equal', 'exact', 'percentage', 'shares', 'itemized']);

// An itemised bill: each line is shared by whoever had it; tax and service are spread on top.
export const MAX_BILL_ITEMS = 50;
export const MAX_ITEM_NAME_LENGTH = 60;

// Percentages are stored in basis points (1% = 100 bp) so 33.33% stays an integer.
export const TOTAL_BASIS_POINTS = 10_000;
export const MAX_SHARES_PER_PERSON = 1_000;

export const EXPENSE_CATEGORIES = Object.freeze([
  'food',
  'groceries',
  'transport',
  'accommodation',
  'entertainment',
  'shopping',
  'utilities',
  'other',
]);

export const GROUP_ROLES = Object.freeze({ OWNER: 'owner', MEMBER: 'member' });

// A payment recorded by the payer waits for the receiver to confirm it. Only confirmed payments
// count towards balances. Payments recorded before statuses existed have no status and count.
export const SETTLEMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
});
export const UNCONFIRMED_STATUSES = Object.freeze([
  SETTLEMENT_STATUS.PENDING,
  SETTLEMENT_STATUS.REJECTED,
]);

// bcrypt only uses the first 72 bytes of a password, so longer input would be silently truncated.
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

export const AUTH_COOKIE_NAME = 'fairshare_token';

// UPI virtual payment address, e.g. "aryan.gupta@okhdfc".
export const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

// Fields of another user that group members are allowed to see.
export const PUBLIC_USER_FIELDS = 'name email upiId';
