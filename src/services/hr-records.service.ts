import { apiClient, apiGet, apiPatch, apiPost, apiPut } from '@/lib/api-client';
import { API_ENDPOINTS } from '@/constants/api-endpoints';
import type {
  AttendanceRecord,
  Paginated,
  PenaltyRecord,
  PayrollRecord,
  PortalPreview,
} from '@/types/api';

export type PeriodPayrollPreview = {
  period: string;
  formulaVersion: string;
  employeeCount: number;
  calculatedCount: number;
  skippedCount: number;
  totalNet: string;
  fx: { source: string; payoutDay: number; rate: string | null; usdtReady: boolean };
  coverage?: {
    employeeCount: number;
    withPolicy: number;
    withoutPolicy: number;
    withPayTags: number;
    withoutPayTags: number;
    holidayCount: number;
    warnings: string[];
  };
  warnings: string[];
  skipped: Array<{ employeeCode: string; reason: string }>;
  rows: Array<{
    employeeId?: string | null;
    employeeCode: string;
    employeeName?: string | null;
    departmentCode?: string | null;
    salaryCurrency?: string | null;
    baseSalary?: string;
    totalBaseSalary?: string;
    payableDays: number;
    periodWorkingDays?: number;
    overtimeDays?: number;
    overtimeHours?: number;
    periodSalary: string;
    grossAmount: string;
    totalDeduction: string;
    netAmount: string;
    usdtAmount?: string | null;
    carryoverAmount: string;
    note?: string | null;
    components?: Array<{
      code: string;
      kind: string;
      label: string;
      amount: string;
      note: string | null;
    }>;
  }>;
  sessionId?: string;
  sessionCode?: string;
  status?: string;
};

export type PeriodPayrollFx = {
  period: string;
  source: string;
  payoutDay: number;
  rate: string | null;
  usdtReady: boolean;
  reason: string | null;
};

export function fetchAttendance(params: Record<string, unknown>) {
  return apiGet<Paginated<AttendanceRecord>>(API_ENDPOINTS.ATTENDANCE, params);
}

export function fetchAttendanceRecord(id: string, source = 'staging') {
  return apiGet<AttendanceRecord>(`${API_ENDPOINTS.ATTENDANCE}/${id}`, { source });
}

export function patchAttendance(id: string, body: Record<string, unknown>) {
  return apiPatch(`${API_ENDPOINTS.ATTENDANCE}/${id}`, body);
}

export function fetchPenalties(params: Record<string, unknown>) {
  return apiGet<Paginated<PenaltyRecord>>(API_ENDPOINTS.PENALTIES, params);
}

export function fetchPenaltyRecord(id: string, source = 'staging') {
  return apiGet<PenaltyRecord>(`${API_ENDPOINTS.PENALTIES}/${id}`, { source });
}

export function patchPenalty(id: string, body: Record<string, unknown>) {
  return apiPatch(`${API_ENDPOINTS.PENALTIES}/${id}`, body);
}

export function fetchPayroll(params: Record<string, unknown>) {
  return apiGet<Paginated<PayrollRecord>>(API_ENDPOINTS.PAYROLL, params);
}

export function fetchPayrollRecord(id: string, source = 'staging') {
  return apiGet<PayrollRecord>(`${API_ENDPOINTS.PAYROLL}/${id}`, { source });
}

export function patchPayroll(id: string, body: Record<string, unknown>) {
  return apiPatch(`${API_ENDPOINTS.PAYROLL}/${id}`, body);
}

export function fetchPeriodPayrollFx(period: string) {
  return apiGet<PeriodPayrollFx>(`${API_ENDPOINTS.PAYROLL}/fx`, { period });
}

export function savePeriodPayrollFx(period: string, rate: string, reason: string) {
  return apiPut<PeriodPayrollFx>(`${API_ENDPOINTS.PAYROLL}/fx`, { period, rate, reason });
}

export async function previewPeriodPayroll(period: string) {
  const { data } = await apiClient.post<PeriodPayrollPreview>(
    `${API_ENDPOINTS.PAYROLL}/calculate/preview`,
    { period },
    { timeout: 180_000 },
  );
  return data;
}

export function generatePeriodPayroll(period: string, reason: string) {
  return apiPost<PeriodPayrollPreview>(`${API_ENDPOINTS.PAYROLL}/calculate`, { period, reason });
}

export function fetchPortalPreview(employeeId: string, period: string) {
  return apiGet<PortalPreview>(`${API_ENDPOINTS.PAYROLL}/portal-preview`, { employeeId, period });
}

export type PeriodAttendancePreview = {
  period: string;
  employeeCount: number;
  calculatedCount: number;
  skippedCount: number;
  skipped: Array<{ employeeCode: string; reason: string }>;
  overtimeDays: number;
  overtimeHours: number;
  specialLeaveDays: number;
  unpaidLeaveDays: number;
  penalizedCount: number;
  penaltyCount: number;
  totalPenalty: string;
  sessionId?: string;
  sessionCode?: string;
};

export async function previewPeriodAttendance(period: string) {
  const { data } = await apiClient.post<PeriodAttendancePreview>(
    `${API_ENDPOINTS.ATTENDANCE}/calculate/preview`,
    { period },
    { timeout: 180_000 },
  );
  return data;
}

export async function generatePeriodAttendance(period: string, reason: string) {
  const { data } = await apiClient.post<PeriodAttendancePreview>(
    `${API_ENDPOINTS.ATTENDANCE}/calculate`,
    { period, reason },
    { timeout: 180_000 },
  );
  return data;
}
