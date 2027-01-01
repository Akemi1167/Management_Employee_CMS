import { apiClient, apiGet, apiPatch, apiPost } from '@/lib/api-client';
import { API_ENDPOINTS } from '@/constants/api-endpoints';
import type {
  Employee,
  EmployeeChangeLogItem,
  EmployeeFileImportResult,
  EmployeePortalAccount,
  EmployeeRosterDriftReport,
  EmployeeWalletImportResult,
  Paginated,
  PayItem,
  SalaryMatchList,
  SalaryWarningList,
} from '@/types/api';

export const WALLET_PLATFORMS = ['BINANCE', 'OTHER'] as const;
export const WALLET_NETWORKS = ['BEP20', 'TRC20', 'ERC20', 'OTHER'] as const;
export const WALLET_IMAGE_MAX_BYTES = 5_242_880;
export const WALLET_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

export type WalletPlatform = (typeof WALLET_PLATFORMS)[number];
export type WalletNetwork = (typeof WALLET_NETWORKS)[number];

export function fetchEmployees(params: Record<string, unknown>) {
  return apiGet<Paginated<Employee>>(API_ENDPOINTS.EMPLOYEES, params);
}

export function fetchSalaryMatches() {
  return apiGet<SalaryMatchList>(`${API_ENDPOINTS.EMPLOYEES}/salary-matches`);
}

export function fetchSalaryWarnings() {
  return apiGet<SalaryWarningList>(`${API_ENDPOINTS.EMPLOYEES}/salary-warnings`);
}

export async function fetchEmployeeRosterDrift(refresh = false) {
  const { data } = await apiClient.get<EmployeeRosterDriftReport>(
    `${API_ENDPOINTS.EMPLOYEES}/roster-drift`,
    {
      params: refresh ? { refresh: '1' } : undefined,
      timeout: 180_000,
    },
  );
  return data;
}

export function fetchEmployee(id: string) {
  return apiGet<Employee>(`${API_ENDPOINTS.EMPLOYEES}/${id}`);
}

export function fetchEmployeeChanges(id: string, params: { page?: number; pageSize?: number } = {}) {
  return apiGet<Paginated<EmployeeChangeLogItem>>(`${API_ENDPOINTS.EMPLOYEES}/${id}/changes`, params);
}

export function fetchEmployeeLarkPayItems(id: string, period?: string) {
  return apiGet<{ items: PayItem[] }>(
    `${API_ENDPOINTS.EMPLOYEES}/${id}/lark-pay-items`,
    period?.trim() ? { period: period.trim() } : undefined,
  );
}

export function createEmployee(body: {
  employeeCode: string;
  fullName: string;
  workEmail?: string | null;
  departmentCode: string;
  regionCode?: string | null;
  position?: string | null;
  employmentStatus?: string;
  payrollProcess?: string;
  unionId?: string | null;
  userId?: string | null;
  hiredAt: string;
  reason: string;
}) {
  return apiPost<Employee>(API_ENDPOINTS.EMPLOYEES, body);
}

export function assignEmployeeRegions(body: {
  regionCode: string;
  departmentCodes?: string[];
  employeeCodes?: string[];
  reason: string;
}) {
  return apiPost<{ regionCode: string; matched: number; modified: number }>(
    `${API_ENDPOINTS.EMPLOYEES}/regions/assign`,
    body,
  );
}

export function deleteEmployee(id: string, reason: string) {
  return apiPost<{ id: string; employeeCode: string }>(
    `${API_ENDPOINTS.EMPLOYEES}/${id}/delete`,
    { reason },
  );
}

export const WIPE_ALL_EMPLOYEES_PHRASE = 'XOA TAT CA NHAN VIEN';

export function wipeAllEmployees(reason: string) {
  return apiPost<{ deleted: Record<string, number> }>(`${API_ENDPOINTS.EMPLOYEES}/wipe-all`, {
    confirmPhrase: WIPE_ALL_EMPLOYEES_PHRASE,
    reason,
  });
}

export function applyPendingSalarySync(id: string, reason: string) {
  return apiPost<Employee>(`${API_ENDPOINTS.EMPLOYEES}/${id}/salary-sync/apply`, { reason });
}

export function dismissPendingSalarySync(id: string, reason: string) {
  return apiPost<Employee>(`${API_ENDPOINTS.EMPLOYEES}/${id}/salary-sync/dismiss`, { reason });
}

export function updateEmployee(
  id: string,
  body: {
    fullName?: string;
    workEmail?: string | null;
    departmentCode?: string;
    regionCode?: string | null;
    position?: string | null;
    hiredAt?: string;
    employmentStatus?: string;
    payrollProcess?: string;
    payrollPolicyCode?: string | null;
    terminatedAt?: string | null;
    baseSalary?: string | null;
    probationSalary?: string | null;
    confirmedSalary?: string | null;
    raiseMax?: string | null;
    reason: string;
  },
) {
  return apiPatch<Employee>(`${API_ENDPOINTS.EMPLOYEES}/${id}`, body);
}

export function provisionEmployeePortal(id: string, reason: string) {
  return apiPost<{ portalAccount: EmployeePortalAccount; temporaryPassword: string }>(
    `${API_ENDPOINTS.EMPLOYEES}/${id}/portal-account`,
    { reason },
  );
}

export function setEmployeePortalPassword(
  id: string,
  body: {
    newPassword: string;
    confirmPassword: string;
    mustChangePassword?: boolean;
    reason: string;
  },
) {
  return apiPost<{ portalAccount: EmployeePortalAccount; created: boolean }>(
    `${API_ENDPOINTS.EMPLOYEES}/${id}/portal-account/password`,
    body,
  );
}

export function resetEmployeePortalPassword(id: string, reason: string) {
  return apiPost<{ portalAccount: EmployeePortalAccount; temporaryPassword: string }>(
    `${API_ENDPOINTS.EMPLOYEES}/${id}/portal-account/password/reset`,
    { reason },
  );
}

export function setEmployeeWallet(
  id: string,
  input: {
    address: string;
    platform: WalletPlatform;
    network: WalletNetwork;
    ownerName?: string;
    reason: string;
    image: File;
    confirmSharedWallet?: boolean;
  },
) {
  const form = new FormData();
  form.append('address', input.address);
  form.append('platform', input.platform);
  form.append('network', input.network);
  if (input.ownerName?.trim()) form.append('ownerName', input.ownerName.trim());
  form.append('reason', input.reason);
  if (input.confirmSharedWallet) form.append('confirmSharedWallet', 'true');
  form.append('image', input.image);
  return apiPost<{
    id: string;
    employeeCode: string;
    wallet: Employee['wallet'];
  }>(`${API_ENDPOINTS.EMPLOYEES}/${id}/wallet`, form);
}

export async function fetchEmployeeWalletImage(id: string) {
  const { data } = await apiClient.get<Blob>(`${API_ENDPOINTS.EMPLOYEES}/${id}/wallet/image`, {
    responseType: 'blob',
  });
  if (data.type.includes('application/json')) {
    throw new Error('Khong tai duoc anh vi');
  }
  return data;
}

export async function importEmployees(file: File) {
  const form = new FormData();
  form.append('file', file);
  const { data } = await apiClient.post<EmployeeFileImportResult>(
    `${API_ENDPOINTS.EMPLOYEES}/import`,
    form,
  );
  return data;
}

export async function importEmployeeWallets(file: File, reason: string, confirmSharedWallets = false) {
  const form = new FormData();
  form.append('file', file);
  form.append('reason', reason);
  if (confirmSharedWallets) form.append('confirmSharedWallets', 'true');
  const { data } = await apiClient.post<EmployeeWalletImportResult>(
    `${API_ENDPOINTS.EMPLOYEES}/wallets/import`,
    form,
    { timeout: 180_000 },
  );
  return data;
}
