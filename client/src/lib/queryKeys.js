/**
 * TanStack Query cache keys in one place. Group-scoped keys all start with
 * ['groups', groupId], so invalidating that prefix refreshes the group, its balances,
 * expenses and settlements together after any change.
 */
export const queryKeys = {
  me: ['me'],
  dashboard: ['dashboard'],
  groups: ['groups'],
  group: (groupId) => ['groups', groupId],
  balances: (groupId) => ['groups', groupId, 'balances'],
  expenses: (groupId, params) => ['groups', groupId, 'expenses', params],
  settlements: (groupId, params) => ['groups', groupId, 'settlements', params],
};
