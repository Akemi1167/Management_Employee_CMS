import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api-client';
import { API_ENDPOINTS } from '@/constants/api-endpoints';
import type {
  PayTag,
  PayTagBulkResult,
  PayTagCadence,
  PayTagInstallment,
  PayTagKind,
  PayTagSettlement,
} from '@/types/api';

export interface PayTagInput {
  name: string;
  description: string;
  amount?: string;
  kind: PayTagKind;
  cadence: PayTagCadence;
  settlement?: PayTagSettlement;
  applyCutoff?: boolean;
  startAfterMonths?: number;
  halfIfAfterCutoff?: boolean;
  installments?: PayTagInstallment[];
}

/** 0 = chính tháng neo. 1 và neo tháng 01 → ngày 15 tháng 02. Bật ngày 15 và ngày neo sau 15 thì lùi thêm một tháng. */
export function installmentPayDate(
  anchorOn: string,
  monthsAfterAnchor: number,
  applyCutoff = false,
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchorOn);
  if (!match || !Number.isInteger(monthsAfterAnchor) || monthsAfterAnchor < 0) {
    return null;
  }
  const extra = applyCutoff && Number(match[3]) > 15 ? 1 : 0;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + monthsAfterAnchor + extra, 15));
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${date.getUTCFullYear()}-${month}-15`;
}

export function fetchPayTags() {
  return apiGet<{ items: PayTag[] }>(API_ENDPOINTS.PAY_TAGS);
}

export function createPayTag(body: PayTagInput) {
  return apiPost<PayTag>(API_ENDPOINTS.PAY_TAGS, body);
}

export function updatePayTag(id: string, body: PayTagInput) {
  return apiPatch<PayTag>(`${API_ENDPOINTS.PAY_TAGS}/${id}`, body);
}

export function deletePayTag(id: string) {
  return apiDelete<{ id: string }>(`${API_ENDPOINTS.PAY_TAGS}/${id}`);
}

export function assignEmployeePayTag(
  employeeId: string,
  tagId: string,
  anchorOn: string,
  rateKey?: string,
) {
  return apiPost(`${API_ENDPOINTS.EMPLOYEES}/${employeeId}/pay-tags`, {
    tagId,
    anchorOn,
    ...(rateKey ? { rateKey } : {}),
  });
}

export function unassignEmployeePayTag(employeeId: string, tagId: string) {
  return apiDelete(`${API_ENDPOINTS.EMPLOYEES}/${employeeId}/pay-tags/${tagId}`);
}

/** Ngày xuống chức của thẻ cơm. Chuỗi rỗng xóa mốc. */
export function endEmployeePayTag(employeeId: string, tagId: string, endedOn: string) {
  return apiPatch(`${API_ENDPOINTS.EMPLOYEES}/${employeeId}/pay-tags/${tagId}`, { endedOn });
}

export interface PayTagBulkBody {
  anchorOn?: string;
  rateKey?: string;
  rows: Array<{ employeeCode: string; anchorOn?: string }>;
}

export function previewPayTagBulk(tagId: string, body: PayTagBulkBody) {
  return apiPost<PayTagBulkResult>(`${API_ENDPOINTS.PAY_TAGS}/${tagId}/assign/preview`, body);
}

export function applyPayTagBulk(tagId: string, body: PayTagBulkBody & { reason: string }) {
  return apiPost<PayTagBulkResult>(`${API_ENDPOINTS.PAY_TAGS}/${tagId}/assign`, body);
}
