import { API_ENDPOINTS } from '@/constants/api-endpoints';
import { apiGet, apiPatch } from '@/lib/api-client';
import type {
  PayrollPolicy,
  PayrollPolicyDepartmentBinding,
  PayrollPolicyDepartmentStats,
  PayrollPolicyResolve,
} from '@/types/api';

export function resolvePayrollPolicy(params: {
  employeeId?: string;
  departmentCode?: string;
  workMode?: string;
}) {
  return apiGet<PayrollPolicyResolve>(`${API_ENDPOINTS.PAYROLL_POLICIES}/resolve`, params);
}

export function fetchPayrollPolicies() {
  return apiGet<{ items: PayrollPolicy[] }>(API_ENDPOINTS.PAYROLL_POLICIES);
}

export function fetchPayrollPolicyDepartments() {
  return apiGet<{ items: PayrollPolicyDepartmentStats[] }>(
    `${API_ENDPOINTS.PAYROLL_POLICIES}/departments`,
  );
}

export function updatePayrollPolicyBindings(
  id: string,
  departmentBindings: PayrollPolicyDepartmentBinding[],
) {
  return apiPatch<PayrollPolicy>(`${API_ENDPOINTS.PAYROLL_POLICIES}/${id}`, { departmentBindings });
}
