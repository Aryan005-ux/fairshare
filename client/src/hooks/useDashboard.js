import { useQuery } from '@tanstack/react-query';
import { dashboardApi } from '../api/endpoints.js';
import { queryKeys } from '../lib/queryKeys.js';

export function useDashboardSummary() {
  return useQuery({ queryKey: queryKeys.dashboard, queryFn: dashboardApi.summary });
}
