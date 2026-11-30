import { API_ENDPOINTS } from '@/constants/api-endpoints';
import { apiGet } from '@/lib/api-client';
import type { PayrollPolicyResolve } from '@/types/api';

export function resolvePayrollPolicy(params: {
  employeeId?: string;
  departmentCode?: string;
  workMode?: string;
}) {
  return apiGet<PayrollPolicyResolve>(`${API_ENDPOINTS.PAYROLL_POLICIES}/resolve`, params);
}
