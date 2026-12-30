import { isRealIsoDay } from '@/lib/pay-tag-bulk';
import { computePayTagPayroll, DEFAULT_CUTOFF_DAY, firstPayTagSchedule } from '@/lib/pay-tag-schedule';
import { calculateYearEnd, isYearEnd, type YearEndResult } from '@/lib/year-end-pay';
import type { PayTagBulkBody } from '@/services/pay-tag.service';
import type { PayTag, PayTagAnchorType, PayTagGroup, PayTagPerson, YearEndSnapshot } from '@/types/api';

export interface Draft {
  scope: 'pick' | 'all' | 'paste';
  toggled: string[];
  paste: string;
  days: Record<string, string>;
  bases: Record<string, string>;
  levels: Record<string, string>;
  level: string;
}

export const fresh = (): Draft => ({ scope: 'pick', toggled: [], paste: '', days: {}, bases: {}, levels: {}, level: '' });

export function assignmentDayLabel(tag: PayTag) {
  if (tag.settlement === 'RED_ENVELOPE_2026') return 'tagRows.confirmedOn';
  if (tag.settlement === 'THIRTEENTH_2026') return 'tagRows.officialHire';
  return 'tagRows.start';
}

export function anchorType(tag: PayTag): PayTagAnchorType {
  if (tag.settlement === 'MEAL') return 'PROMOTION';
  // Only tags explicitly configured to use the hire date may prefill it.
  return tag.anchorType ?? 'START';
}

export interface Row {
  code: string;
  name: string;
  hired: string;
  cutoffDay?: number;
  day: string;
  level: string;
  selected: boolean;
  pasted?: boolean;
  old: boolean;
  previous?: PayTagPerson['payTagAssignments'][number];
  yearEnd?: YearEndResult;
  error: YearEndResult['error'] | 'after' | 'rate';
}

interface Issue {
  line: number;
  code: string;
  reason: 'code' | 'outside' | 'duplicate' | 'columns' | 'salaryColumns';
}

export interface Plan {
  tag: PayTag;
  rows: Row[];
  chosen: Row[];
  ready: Row[];
  keep: number;
  missing: number;
  issues: Issue[];
}

function parseSheet(text: string, people: PayTagPerson[], salary: boolean) {
  const members = new Set(people.map(p => p.employeeCode.toUpperCase()));
  const values = new Map<string, { day: string; basis?: string }>();
  const issues: Issue[] = [];
  let first = true;
  text.split(/\r?\n/).forEach((raw, index) => {
    if (!raw.trim()) return;
    const cells = raw.split(raw.includes('\t') ? '\t' : raw.includes(';') ? ';' : ',')
      .map(cell => cell.trim().replace(/^["']|["']$/g, ''));
    const [key, second = '', third = ''] = cells;
    const date = salary && cells.length === 2 ? '' : second;
    const basis = salary ? (cells.length === 2 ? second : third) : undefined;
    const code = key.toUpperCase();
    const header = first && ['MÃ NV','MÃ NHÂN VIÊN','MA NV','MA NHAN VIEN','EMPLOYEE CODE','EMPLOYEECODE','CODE','工号','卡号'].includes(code);
    first = false;
    if (header) return;
    const reason = !/^[A-Z0-9._-]{1,64}$/.test(code) ? 'code'
      : salary && cells.length > 3 ? 'salaryColumns' : !salary && cells.slice(2).some(Boolean) ? 'columns'
      : !members.has(code) ? 'outside' : values.has(code) ? 'duplicate' : null;
    if (reason) {
      issues.push({ line: index + 1, code, reason });
      return;
    }
    const vn = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date);
    const day = vn ? `${vn[3]}-${vn[2].padStart(2,'0')}-${vn[1].padStart(2,'0')}` : date;
    values.set(code, { day, basis });
  });
  return { values, issues };
}

export function planFor(tag: PayTag, people: PayTagPerson[], draft: Draft, personal: boolean): Plan {
  const salary = tag.settlement === 'THIRTEENTH_2026';
  const sheet = draft.scope === 'paste' ? parseSheet(draft.paste, people, salary) : null;
  const toggled = new Set(draft.toggled);
  const hire = anchorType(tag) === 'HIRE';
  const rows = people.map((person): Row => {
    const code = person.employeeCode;
    const hired = person.hiredAt?.slice(0,10) || '';
    const pasted = sheet?.values.get(code.toUpperCase());
    const selected = personal || (sheet ? pasted !== undefined && !toggled.has(code) :
      draft.scope === 'all' ? !toggled.has(code) : toggled.has(code));
    const previous = person.payTagAssignments.find(a => a.tagId === tag.id);
    const locked = previous && !personal;
    const day = locked ? previous.anchorOn :
      draft.days[code] ?? previous?.anchorOn ?? (pasted?.day || (hire ? hired : ''));
    if (isYearEnd(tag.settlement)) {
      const basis = locked ? previous.yearEndBasis : draft.bases[code] ?? previous?.yearEndBasis ?? pasted?.basis;
      const old = !!previous && day === previous.anchorOn && (!salary || basis === previous.yearEndBasis);
      // Keep historic grants stable even if the catalog rate or employee profile has since changed.
      const yearEnd = calculateYearEnd({
        settlement: tag.settlement, anchorOn: day, basis,
        hiredOn: old ? previous.yearEndHireOn ?? hired : hired,
        rates: old && previous.rateKey && previous.yearEndBasis
          ? [{ key: previous.rateKey, amount: previous.yearEndBasis }] : tag.rates,
      });
      return {
        name: person.fullName, code, hired, previous, selected, pasted: !!pasted, day, old, yearEnd,
        level: old ? previous.rateKey ?? '' : yearEnd.rateKey,
        error: selected && !old ? yearEnd.error : '',
      };
    }
    const level = locked ? previous.rateKey ?? '' :
      draft.levels[code] ?? previous?.rateKey ?? draft.level;
    const old = !!previous && day === previous.anchorOn && level === (previous.rateKey ?? '');
    const error = !selected || old ? '' : !day ? 'missing' : !isRealIsoDay(day) ? 'invalid'
      : day < hired ? 'before' : previous?.endedOn && day > previous.endedOn ? 'after'
      : tag.rates?.length && !tag.rates.some(r => r.key === level) ? 'rate' : '';
    return { name: person.fullName, code, hired, cutoffDay: person.cutoffDay, previous, selected, day, level, old, error };
  });
  const chosen = rows.filter(r => r.selected);
  const ready = chosen.filter(r => !r.old && !r.error);
  const keep = chosen.filter(r => r.old).length;
  return { tag, rows, chosen, ready, keep, missing: chosen.length - ready.length - keep, issues: sheet?.issues ?? [] };
}

// Only compute visible rows. A receipt is derived, never posted as the employee's start date.
export function firstPayment(tag: PayTag, row: Pick<Row, 'day' | 'level' | 'cutoffDay' | 'previous' | 'error' | 'yearEnd' | 'old'>) {
  const { day, level, previous, error, cutoffDay = DEFAULT_CUTOFF_DAY } = row;
  if (!tag.enabled || (error && error !== 'rate') || !isRealIsoDay(day)) return null;
  const schedule = firstPayTagSchedule(tag, day, cutoffDay);
  if (!schedule) return null;
  if (isYearEnd(tag.settlement)) {
    const amount = row.yearEnd && !row.old ? row.yearEnd.amount : Number(previous?.yearEndAmount);
    return amount > 0 ? { ...schedule, amount } : null;
  }
  if (tag.rates?.length && !tag.rates.some(rate => rate.key === level)) {
    return { ...schedule, amount: null };
  }
  const payroll = computePayTagPayroll({
    period: schedule.period, cutoffDay, tags: [tag],
    assignments: [{ tagId: tag.id, anchorOn: day, rateKey: level, endedOn: previous?.endedOn }],
  });
  const amount = payroll.raiseTotal + payroll.allowanceTotal;
  return amount > 0 ? { ...schedule, amount } : null;
}

export type Operation = {
  tagId: string;
  tagName: string;
} & (
  | { type: 'add'; body: PayTagBulkBody }
  | { type: 'correct'; employeeId: string; body: YearEndSnapshot & {
    anchorOn: string; rateKey?: string; previousAnchorOn: string; previousRateKey?: string;
    previousYearEndBasis?: string;
  } }
);

export type Target = { group: PayTagGroup; employeeId?: never } | { group?: never; employeeId: string };

// Each API request has one tag and rate. Bound the number of sequential employee writes
// per request and keep the exact checked batches for confirmation / step-up.
export function buildOperations(plans: Plan[], target: Target): Operation[] {
  const operations: Operation[] = [];
  for (const { tag, ready } of plans) {
    const ref = { tagId: tag.id, tagName: tag.name };
    const rates = new Map<string, PayTagBulkBody['rows']>();
    for (const row of ready) {
      const snapshot = row.yearEnd && {
        yearEndBasis: row.yearEnd.basis, yearEndAmount: String(row.yearEnd.amount), yearEndHireOn: row.hired,
      };
      if (row.previous) {
        if (!target.employeeId) throw new Error('Individual correction only');
        operations.push({ ...ref, type: 'correct', employeeId: target.employeeId, body: {
          anchorOn: row.day, rateKey: row.level || undefined, previousAnchorOn: row.previous.anchorOn,
          previousRateKey: row.previous.rateKey || undefined,
          ...(snapshot && { ...snapshot, previousYearEndBasis: row.previous.yearEndBasis }),
        } });
        continue;
      }
      const batch = rates.get(row.level) ?? [];
      batch.push({ employeeCode: row.code, anchorOn: row.day, ...snapshot });
      rates.set(row.level, batch);
    }
    for (const [rate, rows] of rates) {
      for (let start = 0; start < rows.length; start += 100) {
        operations.push({ ...ref, type: 'add', body: {
          ...target.group, rateKey: rate || undefined, rows: rows.slice(start, start + 100),
        } });
      }
    }
  }
  return operations;
}
