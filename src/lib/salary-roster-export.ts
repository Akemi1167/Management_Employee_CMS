import {
  downloadXlsx,
  XLSX_STYLE,
  type XlsxCell,
  type XlsxRow,
  type XlsxSheet,
} from '@/lib/xlsx-workbook';
import { fetchEmployees } from '@/services/employee.service';
import type { Employee } from '@/types/api';

const PAGE_SIZE = 200;
const MAX_PAGES = 50;

export interface SalaryRosterExportFilters {
  query?: string;
  departmentCode?: string;
  regionCode?: string;
  unassignedRegion?: boolean;
  employmentStatus?: string;
  excludeTerminated?: boolean;
  payrollProcess?: string;
  workMode?: string;
}

export interface SalaryRosterExportLabels {
  title: string;
  sheetSummary: string;
  sheetAll: string;
  summaryHeaders: string[];
  headers: string[];
  missingSalary: string;
}

function toNumber(value: string | number | null | undefined): number | null {
  if (value == null || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function cText(value: string, zebra: boolean): XlsxCell {
  return { v: value, s: zebra ? XLSX_STYLE.TEXT_ZEBRA : XLSX_STYLE.TEXT };
}

function cMoney(value: number | null, zebra: boolean): XlsxCell {
  const style = zebra ? XLSX_STYLE.MONEY_ZEBRA : XLSX_STYLE.MONEY;
  return value == null ? { v: '', s: style } : { v: value, s: style, n: true };
}

function formatDay(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : '';
}

function formatExportTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function hasSalary(row: Employee): boolean {
  const amount = toNumber(row.baseSalary);
  return amount != null && amount > 0;
}

function sortRoster(rows: Employee[]): Employee[] {
  return [...rows].sort(
    (a, b) =>
      a.departmentCode.localeCompare(b.departmentCode) ||
      a.employeeCode.localeCompare(b.employeeCode),
  );
}

function uniqueSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[:\\/?*[\]]/g, '_').trim() || 'KHAC';
  let name = cleaned.slice(0, 31);
  let index = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = `_${index}`;
    name = `${cleaned.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    index += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

function employeeRow(row: Employee, index: number, missingSalary: string): XlsxRow {
  const zebra = index % 2 === 1;
  return [
    cText(row.departmentCode || '', zebra),
    cText(row.employeeCode, zebra),
    cText(row.fullName, zebra),
    cText(row.position || '', zebra),
    cText(formatDay(row.hiredAt), zebra),
    cMoney(toNumber(row.baseSalary), zebra),
    cMoney(toNumber(row.probationSalary), zebra),
    cMoney(toNumber(row.confirmedSalary), zebra),
    cMoney(toNumber(row.raiseMax), zebra),
    cText(row.salaryCurrency || '', zebra),
    cText(row.employmentStatus || '', zebra),
    cText(hasSalary(row) ? '' : missingSalary, zebra),
  ];
}

function rosterSheet(
  name: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: Employee[],
  missingSalary: string,
): XlsxSheet {
  const sheetRows: XlsxRow[] = [
    [{ v: title, s: XLSX_STYLE.TITLE }],
    [{ v: subtitle, s: XLSX_STYLE.SUBTITLE }],
    [],
    headers.map((header) => ({ v: header, s: XLSX_STYLE.HEADER })),
    ...rows.map((row, index) => employeeRow(row, index, missingSalary)),
  ];
  return {
    name,
    rows: sheetRows,
    colWidths: [28, 14, 18, 22, 16, 16, 16, 16, 16, 10, 14, 16],
    freezeRows: 4,
    autoFilterRow: 4,
    rowHeights: { 1: 26, 2: 18, 4: 26 },
    merges: ['A1:L1', 'A2:L2'],
  };
}

export async function fetchSalaryRoster(
  filters: SalaryRosterExportFilters,
): Promise<Employee[]> {
  const all: Employee[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await fetchEmployees({
      ...filters,
      page,
      pageSize: PAGE_SIZE,
    });
    all.push(...res.items);
    if (all.length >= res.total || res.items.length < PAGE_SIZE) break;
  }
  return sortRoster(all);
}

export function buildSalaryRosterSheets(
  rows: Employee[],
  labels: SalaryRosterExportLabels,
): XlsxSheet[] {
  const exportedAt = formatExportTime(new Date());
  const subtitle = `Xuất lúc: ${exportedAt}  |  ${rows.length} nhân viên`;
  const used = new Set<string>();
  const byDepartment = new Map<string, Employee[]>();
  for (const row of rows) {
    const key = row.departmentCode?.trim() || 'KHAC';
    const list = byDepartment.get(key) ?? [];
    list.push(row);
    byDepartment.set(key, list);
  }

  const summaryRows: XlsxRow[] = [
    [{ v: labels.title, s: XLSX_STYLE.TITLE }],
    [{ v: subtitle, s: XLSX_STYLE.SUBTITLE }],
    [],
    labels.summaryHeaders.map((header) => ({ v: header, s: XLSX_STYLE.HEADER })),
  ];
  [...byDepartment.entries()].forEach(([department, items], index) => {
    const zebra = index % 2 === 1;
    const withSalary = items.filter(hasSalary).length;
    summaryRows.push([
      cText(department, zebra),
      cMoney(items.length, zebra),
      cMoney(withSalary, zebra),
      cMoney(items.length - withSalary, zebra),
    ]);
  });

  const sheets: XlsxSheet[] = [
    {
      name: uniqueSheetName(labels.sheetSummary, used),
      rows: summaryRows,
      colWidths: [32, 14, 14, 14],
      freezeRows: 4,
      autoFilterRow: 4,
      rowHeights: { 1: 26, 2: 18, 4: 26 },
      merges: ['A1:D1', 'A2:D2'],
    },
    rosterSheet(
      uniqueSheetName(labels.sheetAll, used),
      labels.title,
      subtitle,
      labels.headers,
      rows,
      labels.missingSalary,
    ),
  ];

  for (const [department, items] of byDepartment) {
    sheets.push(
      rosterSheet(
        uniqueSheetName(department, used),
        `${labels.title} — ${department}`,
        subtitle,
        labels.headers,
        items,
        labels.missingSalary,
      ),
    );
  }

  return sheets;
}

export async function exportSalaryRosterXlsx(
  filters: SalaryRosterExportFilters,
  labels: SalaryRosterExportLabels,
) {
  const rows = await fetchSalaryRoster(filters);
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `luong-co-ban-hien-tai-${stamp}.xlsx`;
  downloadXlsx(filename, buildSalaryRosterSheets(rows, labels));
  return { filename, totalRows: rows.length };
}
