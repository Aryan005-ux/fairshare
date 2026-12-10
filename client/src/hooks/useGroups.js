import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { groupsApi } from '../api/endpoints.js';
import { queryKeys } from '../lib/queryKeys.js';

/**
 * Any change to a group's money or membership can affect the group page, the group list
 * and the dashboard totals, so mutations refresh all three.
 */
export function useInvalidateGroupData() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.groups }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
    ]);
}

export function useGroups() {
  return useQuery({
    queryKey: queryKeys.groups,
    queryFn: groupsApi.list,
    select: (data) => data.groups,
  });
}

export function useGroup(groupId) {
  return useQuery({
    queryKey: queryKeys.group(groupId),
    queryFn: () => groupsApi.get(groupId),
    select: (data) => data.group,
  });
}

export function useBalances(groupId) {
  return useQuery({
    queryKey: queryKeys.balances(groupId),
    queryFn: () => groupsApi.balances(groupId),
  });
}

export function useCreateGroup() {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: groupsApi.create,
    onSuccess: invalidate,
  });
}

export function useUpdateGroup(groupId) {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: (body) => groupsApi.update(groupId, body),
    onSuccess: invalidate,
  });
}

export function useDeleteGroup(groupId) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: () => groupsApi.remove(groupId),
    onSuccess: () => {
      // The group is gone: drop its cached data instead of refetching it (which would 404).
      queryClient.removeQueries({ queryKey: queryKeys.group(groupId) });
      return invalidate();
    },
  });
}

export function useAddMember(groupId) {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: (email) => groupsApi.addMember(groupId, email),
    onSuccess: invalidate,
  });
}

export function useRemoveMember(groupId) {
  const invalidate = useInvalidateGroupData();
  return useMutation({
    mutationFn: (userId) => groupsApi.removeMember(groupId, userId),
    onSuccess: invalidate,
  });
}
