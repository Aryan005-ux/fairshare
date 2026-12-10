import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { expensesApi } from '../api/endpoints.js';
import { queryKeys } from '../lib/queryKeys.js';
import { useInvalidateGroupData } from './useGroups.js';

export const EXPENSES_PAGE_SIZE = 10;

export function useExpenses(groupId, { page, category }) {
  const params = { page, limit: EXPENSES_PAGE_SIZE, ...(category && { category }) };
  return useQuery({
    queryKey: queryKeys.expenses(groupId, params),
    queryFn: () => expensesApi.list(groupId, params),
    // Keep showing the current page while the next one loads, instead of flashing a spinner.
    placeholderData: keepPreviousData,
  });
}

export function useSaveExpense(groupId) {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: ({ expenseId, body }) =>
      expenseId ? expensesApi.replace(groupId, expenseId, body) : expensesApi.create(groupId, body),
    onSuccess: invalidate,
  });
}

export function useDeleteExpense(groupId) {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: (expenseId) => expensesApi.remove(groupId, expenseId),
    onSuccess: invalidate,
  });
}
