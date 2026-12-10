/** Wording for a net balance: positive = owed money, negative = owes money. */
export function balanceLabel(paise) {
  if (paise > 0) return 'you are owed';
  if (paise < 0) return 'you owe';
  return 'settled up';
}

/** Same, about another person. */
export function otherBalanceLabel(paise) {
  if (paise > 0) return 'gets back';
  if (paise < 0) return 'owes';
  return 'settled up';
}
