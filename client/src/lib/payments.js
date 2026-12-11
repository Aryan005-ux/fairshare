/** Payments without a status were recorded before confirmation existed, and count. */
export const statusOf = (settlement) => settlement.status ?? 'confirmed';
