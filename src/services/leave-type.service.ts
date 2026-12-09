import { API_ENDPOINTS } from '@/constants/api-endpoints';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api-client';
import type { LeaveTypeRule } from '@/types/api';

export function fetchLeaveTypes(params?: { enabledOnly?: boolean }) {
  return apiGet<LeaveTypeRule[]>(API_ENDPOINTS.LEAVE_TYPES, params);
}

export function createLeaveType(body: {
  keyword: string;
  label: string;
  deductionPercent: number;
  enabled?: boolean;
  note?: string | null;
}) {
  return apiPost<LeaveTypeRule>(API_ENDPOINTS.LEAVE_TYPES, body);
}

export function updateLeaveType(
  id: string,
  body: Partial<{
    keyword: string;
    label: string;
    deductionPercent: number;
    enabled: boolean;
    note: string | null;
  }>,
) {
  return apiPatch<LeaveTypeRule>(`${API_ENDPOINTS.LEAVE_TYPES}/${id}`, body);
}

export function deleteLeaveType(id: string) {
  return apiDelete<{ deleted: true }>(`${API_ENDPOINTS.LEAVE_TYPES}/${id}`);
}
