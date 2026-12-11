import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { settlementsApi } from '../api/endpoints.js';
import { queryKeys } from '../lib/queryKeys.js';
import { useInvalidateGroupData } from './useGroups.js';

export const SETTLEMENTS_PAGE_SIZE = 10;

export function useSettlements(groupId, { page }) {
  const params = { page, limit: SETTLEMENTS_PAGE_SIZE };
  return useQuery({
    queryKey: queryKeys.settlements(groupId, params),
    queryFn: () => settlementsApi.list(groupId, params),
    placeholderData: keepPreviousData,
  });
}

export function useRecordSettlement(groupId) {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: (body) => settlementsApi.create(groupId, body),
    onSuccess: invalidate,
  });
}

export function useDeleteSettlement(groupId) {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: (settlementId) => settlementsApi.remove(groupId, settlementId),
    onSuccess: invalidate,
  });
}

/** The receiver confirms or rejects a pending payment. Takes the group per call (dashboard). */
export function useRespondToSettlement() {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: ({ groupId, settlementId, status }) =>
      settlementsApi.respond(groupId, settlementId, status),
    onSuccess: invalidate,
  });
}
