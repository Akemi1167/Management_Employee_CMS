import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api-client';
import { DEFAULT_CUTOFF_DAY, indexToPeriod, payTagReceiptDate, periodToIndex } from '@/lib/pay-tag-schedule';
import { API_ENDPOINTS } from '@/constants/api-endpoints';
import type {
  EmployeeWorkMode,
  PayTag,
  PayTagAnchorType,
  PayTagBulkResult,
  PayTagCadence,
  PayTagGroup,
  PayTagInstallment,
  PayTagKind,
  PayTagPerson,
  PayTagSettlement,
  YearEndSnapshot,
} from '@/types/api';

export interface PayTagInput {
  name: string;
  description: string;
  anchorType?: PayTagAnchorType;
  group?: string;
  rates?: PayTag['rates'];
  currency?: string;
  amount?: string;
  kind: PayTagKind;
  cadence: PayTagCadence;
  settlement?: PayTagSettlement;
  applyCutoff?: boolean;
  startAfterMonths?: number;
  halfIfAfterCutoff?: boolean;
  installments?: PayTagInstallment[];
}

/** Đợt +1 từ tháng 01 vào kỳ tháng 02, trả ngày 15/03 nếu không lùi kỳ do mốc chốt. */
export function installmentPayDate(
  anchorOn: string,
  monthsAfterAnchor: number,
  applyCutoff = false,
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchorOn);
  if (!match || !Number.isInteger(monthsAfterAnchor) || monthsAfterAnchor < 0) {
    return null;
  }
  const start = periodToIndex(anchorOn.slice(0, 7));
  if (start === null) return null;
  const extra = applyCutoff && Number(match[3]) > DEFAULT_CUTOFF_DAY ? 1 : 0;
  return payTagReceiptDate(indexToPeriod(start + monthsAfterAnchor + extra));
}

export function fetchPayTags() {
  return apiGet<{ items: PayTag[] }>(API_ENDPOINTS.PAY_TAGS);
}

export function fetchTagDepartments() {
  return apiGet<{
    items: Array<{
      departmentCode: string;
      byWorkMode: Record<EmployeeWorkMode, number>;
      assignedByWorkMode?: Record<EmployeeWorkMode, number>;
    }>;
  }>(`${API_ENDPOINTS.PAY_TAGS}/departments`);
}

export function fetchTagRoster(group: PayTagGroup) {
  return apiGet<{ items: PayTagPerson[] }>(`${API_ENDPOINTS.PAY_TAGS}/roster`, group);
}

export function correctEmployeePayTag(employeeId: string, tagId: string, body: YearEndSnapshot & {
  anchorOn: string; rateKey?: string; reason: string; previousAnchorOn: string; previousRateKey?: string;
  previousYearEndBasis?: string;
}) {
  return apiPatch(`${API_ENDPOINTS.EMPLOYEES}/${employeeId}/pay-tags/${tagId}/assignment`, body);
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

export interface PayTagBulkBody extends Partial<PayTagGroup> {
  anchorOn?: string;
  rateKey?: string;
  rows: Array<YearEndSnapshot & { employeeCode: string; anchorOn?: string }>;
}

export function previewPayTagBulk(tagId: string, body: PayTagBulkBody) {
  return apiPost<PayTagBulkResult>(`${API_ENDPOINTS.PAY_TAGS}/${tagId}/assign/preview`, body);
}

export function applyPayTagBulk(tagId: string, body: PayTagBulkBody & { reason: string }) {
  return apiPost<PayTagBulkResult>(`${API_ENDPOINTS.PAY_TAGS}/${tagId}/assign`, body);
}
