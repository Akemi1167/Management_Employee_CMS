import { API_ENDPOINTS } from '@/constants/api-endpoints';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api-client';
import type { Holiday } from '@/types/api';

export function fetchHolidays(params?: { year?: string; period?: string; enabledOnly?: boolean }) {
  return apiGet<Holiday[]>(API_ENDPOINTS.HOLIDAYS, params);
}

export function createHoliday(body: {
  date: string;
  name: string;
  overtimeMultiplier: number;
  enabled?: boolean;
  note?: string | null;
}) {
  return apiPost<Holiday>(API_ENDPOINTS.HOLIDAYS, body);
}

export function updateHoliday(
  id: string,
  body: Partial<{
    date: string;
    name: string;
    overtimeMultiplier: number;
    enabled: boolean;
    note: string | null;
  }>,
) {
  return apiPatch<Holiday>(`${API_ENDPOINTS.HOLIDAYS}/${id}`, body);
}

export function deleteHoliday(id: string) {
  return apiDelete<{ deleted: true }>(`${API_ENDPOINTS.HOLIDAYS}/${id}`);
}
