import { payItemCurrency } from '@/lib/provisional-payroll';
import {
  downloadXlsx,
  XLSX_STYLE,
  type XlsxCell,
  type XlsxRow,
  type XlsxSheet,
} from '@/lib/xlsx-workbook';
import { fetchPayItems } from '@/services/pay-item.service';
import type { PayItem, PayItemType } from '@/types/api';

export type PayItemExportScope = 'all' | 'penalty' | 'overtime' | 'bonus';

export const EXPORT_TYPE_GROUPS: Record<Exclude<PayItemExportScope, 'all'>, readonly string[]> = {
  penalty: ['PENALTY'],
  overtime: ['OVERTIME', 'OVERTIME_HOUR', 'OVERTIME_DAY'],
  bonus: ['COMMISSION', 'BONUS'],
};

const PAGE_SIZE = 200;
const MAX_PAGES_PER_TYPE = 50;

export interface PayItemExportFilters {
  period?: string;
  status?: string;
  source?: string;
  employeeCode?: string;
}

async function fetchAllForType(typeCode: string, filters: PayItemExportFilters): Promise<PayItem[]> {
  const all: PayItem[] = [];
  for (let page = 1; page <= MAX_PAGES_PER_TYPE; page += 1) {
    const res = await fetchPayItems({
      period: filters.period || undefined,
      status: filters.status || undefined,
      source: filters.source || undefined,
      employeeCode: filters.employeeCode?.trim() || undefined,
      payItemTypeCode: typeCode,
      page,
      pageSize: PAGE_SIZE,
    });
    all.push(...res.items);
    if (all.length >= res.total || res.items.length < PAGE_SIZE) break;
  }
  return all;
}

async function fetchGroup(
  group: Exclude<PayItemExportScope, 'all'>,
  filters: PayItemExportFilters,
): Promise<PayItem[]> {
  const lists = await Promise.all(
    EXPORT_TYPE_GROUPS[group].map((code) => fetchAllForType(code, filters)),
  );
  return lists
    .flat()
    .sort((a, b) => (b.occurredOn || '').localeCompare(a.occurredOn || '') || b.code.localeCompare(a.code));
}

function toNumber(value: string | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function formatIsoDay(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

function formatExportTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface ExportLabels {
  sheetSummary: string;
  sheetPenalty: string;
  sheetOvertime: string;
  sheetBonus: string;
  headers: string[];
  summaryHeaders: string[];
  yes: string;
  statusLabel: (status: string) => string;
  sourceLabel: (source: string) => string;
}

const DETAIL_COL_WIDTHS = [
  22, // Mã khoản
  10, // Kỳ
  14, // Ngày phát sinh
  15, // Mã nhân viên
  16, // Loại khoản
  24, // Tên loại
  14, // Số giờ / ngày
  17, // Số tiền
  10, // Tiền tệ
  15, // Trạng thái
  14, // Nguồn
  20, // Nguồn Lark
  20, // Mã đơn Lark
  22, // Bản ghi Lark
  11, // Trùng lặp
  38, // Lý do / Ghi chú
];

const SUMMARY_COL_WIDTHS = [26, 14, 14, 16, 20];

function cText(v: string, zebra: boolean): XlsxCell {
  return { v, s: zebra ? XLSX_STYLE.TEXT_ZEBRA : XLSX_STYLE.TEXT };
}

function cCenter(v: string, zebra: boolean): XlsxCell {
  return { v, s: zebra ? XLSX_STYLE.CENTER_ZEBRA : XLSX_STYLE.CENTER };
}

function cMoney(v: number | null, zebra: boolean): XlsxCell {
  const s = zebra ? XLSX_STYLE.MONEY_ZEBRA : XLSX_STYLE.MONEY;
  return v == null ? { v: '', s } : { v, s, n: true };
}

function cDecimal(v: number | null, zebra: boolean): XlsxCell {
  const s = zebra ? XLSX_STYLE.DECIMAL_ZEBRA : XLSX_STYLE.DECIMAL;
  return v == null ? { v: '', s } : { v, s, n: true };
}

function buildSubtitle(filters: PayItemExportFilters, exportedAt: string): string {
  const parts = [
    `Kỳ: ${filters.period || 'Tất cả'}`,
    filters.source ? `Nguồn: ${filters.source}` : null,
    filters.status ? `Trạng thái: ${filters.status}` : null,
    filters.employeeCode?.trim() ? `Mã NV: ${filters.employeeCode.trim()}` : null,
    `Xuất lúc: ${exportedAt}`,
  ].filter(Boolean);
  return parts.join('  |  ');
}

function buildDetailSheet(
  sheetName: string,
  title: string,
  subtitle: string,
  items: PayItem[],
  typeLabels: Map<string, string>,
  labels: ExportLabels,
): XlsxSheet {
  const headerRow: XlsxRow = labels.headers.map((h) => ({ v: h, s: XLSX_STYLE.HEADER }));
  const rows: XlsxRow[] = [
    [{ v: title, s: XLSX_STYLE.TITLE }],
    [{ v: subtitle, s: XLSX_STYLE.SUBTITLE }],
    [],
    headerRow,
  ];
  const rowHeights: Record<number, number> = { 1: 26, 2: 18, 3: 8, 4: 26 };

  let totalHours = 0;
  let totalAmount = 0;
  let validCount = 0;
  const foreignTotals = new Map<string, number>();

  items.forEach((item, idx) => {
    const zebra = idx % 2 === 1;
    const isDup = Boolean(item.duplicateOfId);
    const isRejected = (item.status || '').toUpperCase() === 'REJECTED';
    const hoursNum = item.hours != null && item.hours !== '' ? toNumber(item.hours) : null;
    const amountNum = item.amount != null && item.amount !== '' ? toNumber(item.amount) : null;

    if (!isDup && !isRejected) {
      validCount += 1;
      if (hoursNum != null) totalHours += hoursNum;
      const currency = payItemCurrency(item.currency);
      if (amountNum != null && currency === 'VND') totalAmount += amountNum;
      else if (amountNum != null) foreignTotals.set(currency, (foreignTotals.get(currency) ?? 0) + amountNum);
    }

    rows.push([
      cCenter(item.code ?? '', zebra),
      cCenter(item.period ?? '', zebra),
      cCenter(formatIsoDay(item.occurredOn), zebra),
      cCenter(item.employeeCode ?? '', zebra),
      cCenter(item.payItemTypeCode ?? '', zebra),
      cText(typeLabels.get(item.payItemTypeCode) ?? '', zebra),
      cDecimal(hoursNum, zebra),
      cMoney(amountNum, zebra),
      cCenter(item.currency ?? 'VND', zebra),
      cCenter(labels.statusLabel(item.status), zebra),
      cCenter(labels.sourceLabel(item.source), zebra),
      cText(item.larkDataSourceName ?? '', zebra),
      cCenter(item.larkApprovalInstanceId ?? '', zebra),
      cCenter(item.larkBaseRecordId ?? '', zebra),
      isDup ? { v: labels.yes, s: XLSX_STYLE.WARN_CENTER } : cCenter('', zebra),
      cText(item.reason ?? '', zebra),
    ]);
    rowHeights[5 + idx] = 20;
  });

  // Dòng tổng cộng (chỉ tính các dòng hợp lệ, không trùng, không bị từ chối).
  const totalRowIndex = rows.length + 1;
  rows.push([
    { v: `TỔNG CỘNG (${validCount}/${items.length} hợp lệ)`, s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: Number(totalHours.toFixed(2)), s: XLSX_STYLE.TOTAL_DECIMAL, n: true },
    { v: Math.round(totalAmount), s: XLSX_STYLE.TOTAL_MONEY, n: true },
    { v: foreignTotals.size > 0 ? 'VND' : '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
  ]);
  rowHeights[totalRowIndex] = 24;
  for (const [currency, total] of foreignTotals) {
    rowHeights[rows.length + 1] = 24;
    rows.push([
      { v: `TỔNG CỘNG (${currency})`, s: XLSX_STYLE.TOTAL_LABEL },
      ...Array.from({ length: 3 }, () => ({ v: '', s: XLSX_STYLE.TOTAL_LABEL })),
      { v: Number(total.toFixed(2)), s: XLSX_STYLE.TOTAL_DECIMAL, n: true },
    ]);
  }
  const merges = ['A1:P1', 'A2:P2', `A${totalRowIndex}:F${totalRowIndex}`];
  for (const [currency, total] of foreignTotals) {
    const rowIndex = rows.length + 1;
    rows.push([
      { v: `TỔNG CỘNG ${currency}`, s: XLSX_STYLE.TOTAL_LABEL },
      ...Array.from({ length: 6 }, () => ({ v: '', s: XLSX_STYLE.TOTAL_LABEL })),
      { v: Number(total.toFixed(2)), s: XLSX_STYLE.TOTAL_DECIMAL, n: true },
      { v: currency, s: XLSX_STYLE.TOTAL_LABEL },
      ...Array.from({ length: 7 }, () => ({ v: '', s: XLSX_STYLE.TOTAL_LABEL })),
    ]);
    rowHeights[rowIndex] = 24;
    merges.push(`A${rowIndex}:F${rowIndex}`);
  }

  return {
    name: sheetName,
    rows,
    colWidths: DETAIL_COL_WIDTHS,
    freezeRows: 4,
    autoFilterRow: 4,
    rowHeights,
    merges,
  };
}

function summarizeGroup(items: PayItem[]) {
  let duplicates = 0;
  let hours = 0;
  let amount = 0;
  for (const item of items) {
    if (item.duplicateOfId) {
      duplicates += 1;
      continue;
    }
    if ((item.status || '').toUpperCase() === 'REJECTED') continue;
    hours += toNumber(item.hours);
    amount += toNumber(item.amount);
  }
  return { count: items.length, duplicates, hours: Number(hours.toFixed(2)), amount: Number(amount.toFixed(2)) };
}

function buildSummarySheet(
  subtitle: string,
  allGroups: Array<{ name: string; items: PayItem[] }>,
  labels: ExportLabels,
): XlsxSheet {
  // Tách tổng theo tiền tệ để không cộng USD lẫn với VND.
  const groups = allGroups.flatMap((group) => {
    const foreign = [
      ...new Set(group.items.map((item) => payItemCurrency(item.currency)).filter((c) => c !== 'VND')),
    ];
    if (foreign.length === 0) return [{ ...group, currency: 'VND' }];
    return ['VND', ...foreign].map((currency) => ({
      name: `${group.name} (${currency})`,
      currency,
      items: group.items.filter((item) => payItemCurrency(item.currency) === currency),
    }));
  });
  const foreignTotals = new Map<string, number>();
  const rows: XlsxRow[] = [
    [{ v: 'BÁO CÁO TỔNG HỢP ĐỐI CHIẾU ĐƠN PHẠT / TĂNG CA / THƯỞNG', s: XLSX_STYLE.TITLE }],
    [{ v: subtitle, s: XLSX_STYLE.SUBTITLE }],
    [],
    labels.summaryHeaders.map((h) => ({ v: h, s: XLSX_STYLE.HEADER })),
  ];
  const rowHeights: Record<number, number> = { 1: 26, 2: 18, 3: 8, 4: 26 };

  let grandCount = 0;
  let grandDup = 0;
  let grandHours = 0;
  let grandAmount = 0;

  groups.forEach((group, idx) => {
    const zebra = idx % 2 === 1;
    const s = summarizeGroup(group.items);
    grandCount += s.count;
    grandDup += s.duplicates;
    grandHours += s.hours;
    if (group.currency === 'VND') grandAmount += s.amount;
    else foreignTotals.set(group.currency, (foreignTotals.get(group.currency) ?? 0) + s.amount);
    rows.push([
      cText(group.name, zebra),
      cMoney(s.count, zebra),
      s.duplicates > 0 ? { v: s.duplicates, s: XLSX_STYLE.WARN_CENTER, n: true } : cMoney(0, zebra),
      cDecimal(s.hours, zebra),
      group.currency === 'VND' ? cMoney(Math.round(s.amount), zebra) : cDecimal(s.amount, zebra),
    ]);
    rowHeights[5 + idx] = 22;
  });

  const totalRowIndex = rows.length + 1;
  rows.push([
    { v: foreignTotals.size > 0 ? 'TỔNG CỘNG (VND)' : 'TỔNG CỘNG', s: XLSX_STYLE.TOTAL_LABEL },
    { v: grandCount, s: XLSX_STYLE.TOTAL_MONEY, n: true },
    { v: grandDup, s: XLSX_STYLE.TOTAL_MONEY, n: true },
    { v: Number(grandHours.toFixed(2)), s: XLSX_STYLE.TOTAL_DECIMAL, n: true },
    { v: Math.round(grandAmount), s: XLSX_STYLE.TOTAL_MONEY, n: true },
  ]);
  rowHeights[totalRowIndex] = 24;

  return {
    name: labels.sheetSummary,
    rows,
    colWidths: SUMMARY_COL_WIDTHS,
    freezeRows: 4,
    rowHeights,
    merges: ['A1:E1', 'A2:E2'],
  };
}

export async function exportPayItemsReconcileXlsx(input: {
  scope: PayItemExportScope;
  filters: PayItemExportFilters;
  types: PayItemType[];
  labels: ExportLabels;
}): Promise<{ totalRows: number; filename: string }> {
  const typeLabels = new Map(input.types.map((item) => [item.code, item.label]));
  const subtitle = buildSubtitle(input.filters, formatExportTime(new Date()));
  const sheets: XlsxSheet[] = [];
  let totalRows = 0;

  if (input.scope === 'all') {
    const [penalties, overtimes, bonuses] = await Promise.all([
      fetchGroup('penalty', input.filters),
      fetchGroup('overtime', input.filters),
      fetchGroup('bonus', input.filters),
    ]);
    totalRows = penalties.length + overtimes.length + bonuses.length;
    sheets.push(
      buildSummarySheet(
        subtitle,
        [
          { name: input.labels.sheetPenalty, items: penalties },
          { name: input.labels.sheetOvertime, items: overtimes },
          { name: input.labels.sheetBonus, items: bonuses },
        ],
        input.labels,
      ),
    );
    sheets.push(
      buildDetailSheet(
        input.labels.sheetPenalty,
        `CHI TIẾT ĐỐI CHIẾU — ${input.labels.sheetPenalty.toUpperCase()}`,
        subtitle,
        penalties,
        typeLabels,
        input.labels,
      ),
    );
    sheets.push(
      buildDetailSheet(
        input.labels.sheetOvertime,
        `CHI TIẾT ĐỐI CHIẾU — ${input.labels.sheetOvertime.toUpperCase()}`,
        subtitle,
        overtimes,
        typeLabels,
        input.labels,
      ),
    );
    sheets.push(
      buildDetailSheet(
        input.labels.sheetBonus,
        `CHI TIẾT ĐỐI CHIẾU — ${input.labels.sheetBonus.toUpperCase()}`,
        subtitle,
        bonuses,
        typeLabels,
        input.labels,
      ),
    );
  } else {
    const items = await fetchGroup(input.scope, input.filters);
    totalRows = items.length;
    const sheetName =
      input.scope === 'penalty'
        ? input.labels.sheetPenalty
        : input.scope === 'overtime'
          ? input.labels.sheetOvertime
          : input.labels.sheetBonus;
    sheets.push(
      buildDetailSheet(
        sheetName,
        `CHI TIẾT ĐỐI CHIẾU — ${sheetName.toUpperCase()}`,
        subtitle,
        items,
        typeLabels,
        input.labels,
      ),
    );
  }

  const periodTag = input.filters.period || 'all';
  const filename = `doi-chieu-${input.scope}-${periodTag}.xlsx`;
  downloadXlsx(filename, sheets);
  return { totalRows, filename };
}
