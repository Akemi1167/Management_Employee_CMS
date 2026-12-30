import {
  downloadXlsx,
  XLSX_STYLE,
  type XlsxCell,
  type XlsxRow,
  type XlsxSheet,
} from '@/lib/xlsx-workbook';
import type { PeriodPayrollPreview } from '@/services/hr-records.service';

export interface PayrollExportLabels {
  sheetPayroll: string;
  sheetComponents: string;
  sheetSkipped: string;
  title: string;
  headers: string[];
  componentHeaders: string[];
  skippedHeaders: string[];
  earning: string;
  deduction: string;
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

function cDecimal(value: number | null, zebra: boolean): XlsxCell {
  const style = zebra ? XLSX_STYLE.DECIMAL_ZEBRA : XLSX_STYLE.DECIMAL;
  return value == null ? { v: '', s: style } : { v: value, s: style, n: true };
}

function subtitle(preview: PeriodPayrollPreview, exportedAt: string): string {
  const fx = preview.fx.rate ? `Tỷ giá: ${preview.fx.rate} VND/USDT` : 'Tỷ giá: chưa chốt';
  return `Kỳ: ${preview.period}  |  ${fx}  |  Xuất lúc: ${exportedAt}`;
}

function formatExportTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function buildPayrollExportSheets(
  preview: PeriodPayrollPreview,
  labels: PayrollExportLabels,
): XlsxSheet[] {
  const exportedAt = formatExportTime(new Date());
  const sub = subtitle(preview, exportedAt);
  const payrollRows: XlsxRow[] = [
    [{ v: labels.title, s: XLSX_STYLE.TITLE }],
    [{ v: sub, s: XLSX_STYLE.SUBTITLE }],
    [],
    labels.headers.map((header) => ({ v: header, s: XLSX_STYLE.HEADER })),
  ];

  let totalNet = 0;
  let totalGross = 0;
  let totalDeduction = 0;
  let totalUsdt = 0;

  preview.rows.forEach((row, index) => {
    const zebra = index % 2 === 1;
    const net = toNumber(row.netAmount);
    const gross = toNumber(row.grossAmount);
    const deduction = toNumber(row.totalDeduction);
    const usdt = toNumber(row.usdtAmount);
    if (net != null) totalNet += net;
    if (gross != null) totalGross += gross;
    if (deduction != null) totalDeduction += deduction;
    if (usdt != null) totalUsdt += usdt;
    payrollRows.push([
      cText(row.employeeCode, zebra),
      cText(row.employeeName ?? '', zebra),
      cText(row.departmentCode ?? '', zebra),
      cText(row.salaryCurrency ?? 'VND', zebra),
      cMoney(toNumber(row.baseSalary), zebra),
      cMoney(toNumber(row.totalBaseSalary), zebra),
      cDecimal(row.payableDays ?? null, zebra),
      cDecimal(row.periodWorkingDays ?? null, zebra),
      cMoney(toNumber(row.periodSalary), zebra),
      cDecimal(row.overtimeDays ?? null, zebra),
      cDecimal(row.overtimeHours ?? null, zebra),
      cMoney(gross, zebra),
      cMoney(deduction, zebra),
      cMoney(net, zebra),
      cDecimal(usdt, zebra),
      cMoney(toNumber(row.carryoverAmount), zebra),
      cText(row.note ?? '', zebra),
    ]);
  });

  payrollRows.push([
    { v: 'TỔNG', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: totalGross, s: XLSX_STYLE.TOTAL_MONEY, n: true },
    { v: totalDeduction, s: XLSX_STYLE.TOTAL_MONEY, n: true },
    { v: totalNet, s: XLSX_STYLE.TOTAL_MONEY, n: true },
    { v: totalUsdt, s: XLSX_STYLE.TOTAL_DECIMAL, n: true },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
    { v: '', s: XLSX_STYLE.TOTAL_LABEL },
  ]);

  const componentRows: XlsxRow[] = [
    [{ v: labels.sheetComponents, s: XLSX_STYLE.TITLE }],
    [{ v: sub, s: XLSX_STYLE.SUBTITLE }],
    [],
    labels.componentHeaders.map((header) => ({ v: header, s: XLSX_STYLE.HEADER })),
  ];
  let componentIndex = 0;
  for (const row of preview.rows) {
    for (const component of row.components ?? []) {
      const zebra = componentIndex % 2 === 1;
      componentIndex += 1;
      componentRows.push([
        cText(row.employeeCode, zebra),
        cText(row.employeeName ?? '', zebra),
        cText(component.code, zebra),
        cText(component.kind === 'DEDUCTION' ? labels.deduction : labels.earning, zebra),
        cText(component.label, zebra),
        cMoney(toNumber(component.amount), zebra),
        cText(component.note ?? '', zebra),
      ]);
    }
  }

  const skippedRows: XlsxRow[] = [
    [{ v: labels.sheetSkipped, s: XLSX_STYLE.TITLE }],
    [{ v: sub, s: XLSX_STYLE.SUBTITLE }],
    [],
    labels.skippedHeaders.map((header) => ({ v: header, s: XLSX_STYLE.HEADER })),
    ...preview.skipped.map((row, index) => {
      const zebra = index % 2 === 1;
      return [cText(row.employeeCode, zebra), cText(row.reason, zebra)];
    }),
  ];

  return [
    {
      name: labels.sheetPayroll,
      rows: payrollRows,
      colWidths: [14, 18, 16, 10, 16, 16, 12, 12, 16, 12, 12, 16, 16, 16, 12, 14, 36],
      freezeRows: 4,
      autoFilterRow: 4,
      rowHeights: { 1: 26, 2: 18, 4: 26 },
      merges: ['A1:Q1', 'A2:Q2'],
    },
    {
      name: labels.sheetComponents,
      rows: componentRows,
      colWidths: [14, 18, 14, 12, 28, 16, 40],
      freezeRows: 4,
      autoFilterRow: 4,
      rowHeights: { 1: 26, 2: 18, 4: 26 },
      merges: ['A1:G1', 'A2:G2'],
    },
    {
      name: labels.sheetSkipped,
      rows: skippedRows,
      colWidths: [16, 36],
      freezeRows: 4,
      autoFilterRow: 4,
      merges: ['A1:B1', 'A2:B2'],
    },
  ];
}

export function exportPeriodPayrollXlsx(preview: PeriodPayrollPreview, labels: PayrollExportLabels) {
  const filename = `bang-luong-${preview.period}.xlsx`;
  downloadXlsx(filename, buildPayrollExportSheets(preview, labels));
  return { filename, totalRows: preview.rows.length };
}
