/** Export / import cấu hình loại khoản (JSON). */

import type {
  PayItemIntake,
  PayItemType,
  PayItemUnit,
  PayrollComponentCode,
  PayrollComponentKind,
} from '@/types/api';

export const PAY_ITEM_TYPE_EXPORT_KIND = 'pay-item-types' as const;
export const PAY_ITEM_TYPE_EXPORT_VERSION = 1 as const;

export type PayItemTypeExportRow = {
  code: string;
  label: string;
  kind: PayrollComponentKind;
  mapsToPayrollComponent: PayrollComponentCode;
  unit: PayItemUnit;
  intake: PayItemIntake;
  defaultAmount: string | null;
  enabled: boolean;
};

export type PayItemTypeExportPayload = {
  version: typeof PAY_ITEM_TYPE_EXPORT_VERSION;
  kind: typeof PAY_ITEM_TYPE_EXPORT_KIND;
  exportedAt: string;
  types: PayItemTypeExportRow[];
};

export type PayItemTypeUpsertBody = {
  code: string;
  label: string;
  kind: PayrollComponentKind;
  mapsToPayrollComponent: PayrollComponentCode;
  unit: PayItemUnit;
  intake: PayItemIntake;
  defaultAmount: string | null;
  enabled: boolean;
};

const KINDS = new Set<PayrollComponentKind>(['EARNING', 'DEDUCTION']);
const UNITS = new Set<PayItemUnit>(['AMOUNT', 'HOURS', 'BOTH']);
const INTAKES = new Set<PayItemIntake>(['POLICY', 'MANUAL', 'LARK']);
const COMPONENTS = new Set<PayrollComponentCode>([
  'BASE_SALARY',
  'ALLOWANCE',
  'BONUS',
  'OVERTIME',
  'OTHER',
  'ADJUSTMENT',
  'PENALTY',
  'ADVANCE',
  'TAX',
  'INSURANCE',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function toTypeRow(type: PayItemType): PayItemTypeExportRow {
  return {
    code: type.code,
    label: type.label,
    kind: type.kind,
    mapsToPayrollComponent: type.mapsToPayrollComponent,
    unit: type.unit,
    intake: type.intake ?? 'MANUAL',
    defaultAmount: type.defaultAmount ?? null,
    enabled: type.enabled,
  };
}

export function buildPayItemTypesExport(types: PayItemType[]): PayItemTypeExportPayload {
  return {
    version: PAY_ITEM_TYPE_EXPORT_VERSION,
    kind: PAY_ITEM_TYPE_EXPORT_KIND,
    exportedAt: new Date().toISOString(),
    types: types.map(toTypeRow),
  };
}

export function serializePayItemTypesExport(types: PayItemType[]): string {
  return `${JSON.stringify(buildPayItemTypesExport(types), null, 2)}\n`;
}

function parseOneType(raw: unknown): PayItemTypeExportRow {
  if (!isRecord(raw)) throw new Error('INVALID_TYPE');
  const code = asString(raw.code).trim().toUpperCase();
  const label = asString(raw.label).trim();
  if (!code || code.length < 2) throw new Error('MISSING_CODE');
  if (!label) throw new Error('MISSING_LABEL');

  const kindRaw = asString(raw.kind, 'EARNING').toUpperCase() as PayrollComponentKind;
  const unitRaw = asString(raw.unit, 'AMOUNT').toUpperCase() as PayItemUnit;
  const intakeRaw = asString(raw.intake, 'MANUAL').toUpperCase() as PayItemIntake;
  const componentRaw = asString(raw.mapsToPayrollComponent, 'OTHER').toUpperCase() as PayrollComponentCode;

  if (!KINDS.has(kindRaw)) throw new Error('INVALID_KIND');
  if (!UNITS.has(unitRaw)) throw new Error('INVALID_UNIT');
  if (!INTAKES.has(intakeRaw)) throw new Error('INVALID_INTAKE');
  if (!COMPONENTS.has(componentRaw)) throw new Error('INVALID_COMPONENT');

  const defaultAmountRaw = raw.defaultAmount;
  const defaultAmount =
    defaultAmountRaw == null || String(defaultAmountRaw).trim() === ''
      ? null
      : String(defaultAmountRaw).trim().replace(/,/g, '');

  return {
    code,
    label,
    kind: kindRaw,
    mapsToPayrollComponent: componentRaw,
    unit: unitRaw,
    intake: intakeRaw,
    defaultAmount,
    enabled: asBoolean(raw.enabled, true),
  };
}

/**
 * Nhận file catalog `{ kind, types: [...] }`, `{ types: [...] }`, một type object,
 * hoặc mảng types.
 */
export function parsePayItemTypesExport(raw: string | unknown): PayItemTypeExportPayload {
  const data = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
  let list: unknown[] = [];

  if (Array.isArray(data)) {
    list = data;
  } else if (isRecord(data)) {
    if (Array.isArray(data.types)) {
      list = data.types;
    } else if (data.code) {
      list = [data];
    }
  }

  if (list.length === 0) throw new Error('EMPTY');

  const types = list.map(parseOneType);
  const seen = new Set<string>();
  for (const row of types) {
    if (seen.has(row.code)) throw new Error('DUPLICATE_CODE');
    seen.add(row.code);
  }

  return {
    version: PAY_ITEM_TYPE_EXPORT_VERSION,
    kind: PAY_ITEM_TYPE_EXPORT_KIND,
    exportedAt: isRecord(data) ? asString(data.exportedAt, new Date().toISOString()) : new Date().toISOString(),
    types,
  };
}

export function toUpsertBodies(payload: PayItemTypeExportPayload): PayItemTypeUpsertBody[] {
  return payload.types.map((row) => ({ ...row }));
}

export function downloadPayItemTypesExport(types: PayItemType[], fileName = 'pay-item-types.json') {
  const text = serializePayItemTypesExport(types);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function copyText(text: string) {
  await navigator.clipboard.writeText(text);
}
