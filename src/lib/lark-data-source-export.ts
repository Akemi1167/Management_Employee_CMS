/** Export / import cấu hình nguồn đồng bộ Lark (JSON). Không gồm app secret. */

import type {
  LarkDataSource,
  LarkDataSourceKind,
  LarkDataSourcePurpose,
  LarkDataSourceUpsert,
} from '@/types/api';

export const LARK_DATA_SOURCE_EXPORT_KIND = 'lark-data-sources' as const;
export const LARK_DATA_SOURCE_EXPORT_VERSION = 1 as const;

const KINDS = new Set<LarkDataSourceKind>(['BASE', 'SHEET']);
const PURPOSES = new Set<LarkDataSourcePurpose>([
  'ATTENDANCE',
  'PAYROLL',
  'PENALTY',
  'EMPLOYEE',
  'GENERIC',
]);
const FIELD_MAP_MAX_ENTRIES = 40;

export type LarkDataSourceExportRow = {
  code: string;
  name: string;
  kind: LarkDataSourceKind;
  purpose: LarkDataSourcePurpose;
  enabled: boolean;
  sourceUrl: string | null;
  appToken: string | null;
  tableId: string | null;
  viewId: string | null;
  spreadsheetToken: string | null;
  sheetId: string | null;
  range: string | null;
  fieldMap: Record<string, string> | null;
  defaultPayItemTypeCode: string | null;
  syncApplyTerminated: boolean;
  /** null = lịch chung. 0 = không tự đồng bộ nguồn này. */
  syncIntervalMinutes: number | null;
};

export type LarkDataSourceExportPayload = {
  version: typeof LARK_DATA_SOURCE_EXPORT_VERSION;
  kind: typeof LARK_DATA_SOURCE_EXPORT_KIND;
  exportedAt: string;
  sources: LarkDataSourceExportRow[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asInterval(value: unknown): number | null {
  if (value == null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(1440, Math.max(0, Math.trunc(parsed)));
}

function nullableText(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function toSourceRow(source: LarkDataSource): LarkDataSourceExportRow {
  return {
    code: source.code,
    name: source.name,
    kind: source.kind,
    purpose: source.purpose,
    enabled: source.enabled,
    sourceUrl: source.sourceUrl,
    appToken: source.appToken,
    tableId: source.tableId,
    viewId: source.viewId,
    spreadsheetToken: source.spreadsheetToken,
    sheetId: source.sheetId,
    range: source.range,
    fieldMap: source.fieldMap,
    defaultPayItemTypeCode: source.defaultPayItemTypeCode,
    syncApplyTerminated: Boolean(source.syncApplyTerminated),
    syncIntervalMinutes: source.syncIntervalMinutes ?? null,
  };
}

export function buildLarkDataSourcesExport(sources: LarkDataSource[]): LarkDataSourceExportPayload {
  return {
    version: LARK_DATA_SOURCE_EXPORT_VERSION,
    kind: LARK_DATA_SOURCE_EXPORT_KIND,
    exportedAt: new Date().toISOString(),
    sources: sources.map(toSourceRow),
  };
}

export function serializeLarkDataSourcesExport(sources: LarkDataSource[]): string {
  return `${JSON.stringify(buildLarkDataSourcesExport(sources), null, 2)}\n`;
}

function parseFieldMap(value: unknown): Record<string, string> | null {
  if (value == null) return null;
  if (!isRecord(value)) throw new Error('INVALID_FIELD_MAP');
  const entries = Object.entries(value)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .map(([key, text]) => [key.trim(), text.trim()] as const)
    .filter(([key, text]) => key.length > 0 && text.length > 0);
  if (entries.length > FIELD_MAP_MAX_ENTRIES) throw new Error('FIELD_MAP_TOO_LARGE');
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

function parseOneSource(raw: unknown): LarkDataSourceExportRow {
  if (!isRecord(raw)) throw new Error('INVALID_SOURCE');
  const name = asString(raw.name).trim();
  if (name.length < 2) throw new Error('MISSING_NAME');

  const code = asString(raw.code)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .slice(0, 40);
  const kind = asString(raw.kind, 'BASE').toUpperCase() as LarkDataSourceKind;
  const purpose = asString(raw.purpose, 'GENERIC').toUpperCase() as LarkDataSourcePurpose;
  if (!KINDS.has(kind)) throw new Error('INVALID_KIND');
  if (!PURPOSES.has(purpose)) throw new Error('INVALID_PURPOSE');

  const payItemType = asString(raw.defaultPayItemTypeCode).trim();

  return {
    code,
    name: name.slice(0, 120),
    kind,
    purpose,
    enabled: asBoolean(raw.enabled, true),
    sourceUrl: nullableText(asString(raw.sourceUrl)),
    appToken: nullableText(asString(raw.appToken)),
    tableId: nullableText(asString(raw.tableId)),
    viewId: nullableText(asString(raw.viewId)),
    spreadsheetToken: nullableText(asString(raw.spreadsheetToken)),
    sheetId: nullableText(asString(raw.sheetId)),
    range: nullableText(asString(raw.range)),
    fieldMap: parseFieldMap(raw.fieldMap),
    defaultPayItemTypeCode: purpose === 'EMPLOYEE' || payItemType === '' ? null : payItemType.slice(0, 40),
    syncApplyTerminated: purpose === 'EMPLOYEE' ? asBoolean(raw.syncApplyTerminated, false) : false,
    syncIntervalMinutes: asInterval(raw.syncIntervalMinutes),
  };
}

/**
 * Nhận `{ kind, sources: [...] }`, `{ sources|items: [...] }`, một nguồn, hoặc mảng nguồn.
 */
export function parseLarkDataSourcesExport(raw: string | unknown): LarkDataSourceExportPayload {
  let data: unknown;
  try {
    data = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
  } catch {
    throw new Error('INVALID_JSON');
  }

  /**
   * `kind` trên một nguồn là BASE/SHEET. Chỉ file bọc `{ sources }` mới dùng
   * `kind: lark-data-sources`. File loại khoản có `kind` khác và không có `sources`.
   */
  if (
    isRecord(data) &&
    (Array.isArray(data.sources) || Array.isArray(data.items)) &&
    typeof data.kind === 'string' &&
    data.kind !== LARK_DATA_SOURCE_EXPORT_KIND
  ) {
    throw new Error('WRONG_KIND');
  }

  let list: unknown[] = [];
  if (Array.isArray(data)) {
    list = data;
  } else if (isRecord(data)) {
    if (Array.isArray(data.sources)) list = data.sources;
    else if (Array.isArray(data.items)) list = data.items;
    else if (data.name) list = [data];
  }

  if (list.length === 0) throw new Error('EMPTY');

  const sources = list.map(parseOneSource);
  const seen = new Set<string>();
  for (const row of sources) {
    if (!row.code) continue;
    if (seen.has(row.code)) throw new Error('DUPLICATE_CODE');
    seen.add(row.code);
  }

  return {
    version: LARK_DATA_SOURCE_EXPORT_VERSION,
    kind: LARK_DATA_SOURCE_EXPORT_KIND,
    exportedAt: isRecord(data) ? asString(data.exportedAt, new Date().toISOString()) : new Date().toISOString(),
    sources,
  };
}

function optionalText(value: string | null): string | undefined {
  return value ?? undefined;
}

export function toCreateBody(row: LarkDataSourceExportRow): LarkDataSourceUpsert {
  return {
    code: row.code || undefined,
    name: row.name,
    kind: row.kind,
    purpose: row.purpose,
    enabled: row.enabled,
    sourceUrl: optionalText(row.sourceUrl),
    appToken: optionalText(row.appToken),
    tableId: optionalText(row.tableId),
    viewId: optionalText(row.viewId),
    spreadsheetToken: optionalText(row.spreadsheetToken),
    sheetId: optionalText(row.sheetId),
    range: optionalText(row.range),
    fieldMap: row.fieldMap ?? undefined,
    defaultPayItemTypeCode: row.defaultPayItemTypeCode,
    syncApplyTerminated: row.syncApplyTerminated,
    syncIntervalMinutes: row.syncIntervalMinutes,
  };
}

/** PATCH không nhận `kind`. Nguồn đã có giữ loại Base/Sheet cũ. */
export function toUpdateBody(row: LarkDataSourceExportRow): Partial<LarkDataSourceUpsert> {
  return {
    name: row.name,
    purpose: row.purpose,
    enabled: row.enabled,
    sourceUrl: optionalText(row.sourceUrl),
    appToken: optionalText(row.appToken),
    tableId: optionalText(row.tableId),
    viewId: optionalText(row.viewId),
    spreadsheetToken: optionalText(row.spreadsheetToken),
    sheetId: optionalText(row.sheetId),
    range: optionalText(row.range),
    fieldMap: row.fieldMap ?? undefined,
    defaultPayItemTypeCode: row.defaultPayItemTypeCode,
    syncApplyTerminated: row.syncApplyTerminated,
    syncIntervalMinutes: row.syncIntervalMinutes,
  };
}

export function downloadLarkDataSourcesExport(
  sources: LarkDataSource[],
  fileName = 'lark-data-sources.json',
) {
  const text = serializeLarkDataSourcesExport(sources);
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
