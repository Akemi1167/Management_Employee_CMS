import { isRealIsoDay } from '@/lib/pay-tag-bulk';
import { computePayTagPayroll, indexToPeriod, payTagEvents, periodToIndex, type ScheduleTag } from '@/lib/pay-tag-schedule';
import type { PayTagInput } from '@/services/pay-tag.service';
import type { PayTag, PayTagAnchorType, PayTagCadence } from '@/types/api';
import { builderLocales } from './tag-builder-locales';

export const groups = ['MEAL', 'SALARY', 'LEAVE', 'RELOCATION', 'BONUS', 'LIVING', 'OTHER'];
export const anchors: PayTagAnchorType[] = ['EFFECTIVE', 'HIRE', 'PROMOTION', 'RELOCATION', 'START'];
export const yearEndTypes = ['thirteenth', 'redEnvelope'] as const;
export type YearEndType = (typeof yearEndTypes)[number];
export const types = [...yearEndTypes, 'monthly', 'meal', 'once', 'six', 'steps', 'raise'] as const;
export type TagType = (typeof types)[number];
export type Rate = NonNullable<PayTag['rates']>[number];
export const maxSteps = 12;
export const maxTenure = 20;
const maxMonths = 120;

export const yearEndSettlements = { thirteenth: 'THIRTEENTH_2026', redEnvelope: 'RED_ENVELOPE_2026' } as const;

export function isYearEndType(type: TagType): type is YearEndType {
  return type === 'thirteenth' || type === 'redEnvelope';
}

function yearEndTerms(type: YearEndType) {
  return {
    group: 'BONUS', kind: 'TEMPORARY', cadence: 'ONCE', currency: 'VND',
    anchorType: type === 'thirteenth' ? 'HIRE' : 'START',
    applyCutoff: false, halfIfAfterCutoff: false, startAfterMonths: 0,
  } as const;
}

function locale(language: string) {
  return builderLocales[language === 'en' || language === 'zh' ? language : 'vi'];
}

export function tenureRate(n: number, language = 'vi', amount = ''): Rate {
  return { key: `YEAR_${n}`, label: locale(language).yearEnd.year.replace('{{n}}', String(n)), amount };
}

export interface Draft {
  type: TagType;
  name: string;
  description: string;
  group: string;
  anchorType?: PayTagAnchorType;
  currency: string;
  amount: string;
  multiple: boolean;
  rates: Rate[];
  installments: Array<{ monthsAfterAnchor: string; amount: string }>;
  cadence: PayTagCadence;
  kind: PayTag['kind'];
  applyCutoff: boolean;
  halfIfAfterCutoff: boolean;
  startAfterMonths: string;
}

export function tagType(tag: PayTag): TagType {
  if (tag.settlement === yearEndSettlements.thirteenth) return 'thirteenth';
  if (tag.settlement === yearEndSettlements.redEnvelope) return 'redEnvelope';
  if (tag.cadence === 'INSTALLMENTS') return 'steps';
  if (tag.settlement === 'MEAL') return 'meal';
  if (tag.kind === 'PERMANENT') return 'raise';
  if (tag.cadence === 'EVERY_6_MONTHS') return 'six';
  return tag.cadence === 'ONCE' ? 'once' : 'monthly';
}

export function newDraft(type: TagType, language = 'vi'): Draft {
  if (isYearEndType(type)) {
    const red = type === 'redEnvelope';
    const amount = red ? '20000000' : '0';
    return {
      ...yearEndTerms(type), type, startAfterMonths: '0', name: locale(language).types[type], description: '',
      amount, multiple: red, rates: red ? [tenureRate(1, language, amount)] : [], installments: [],
    };
  }
  const defaults: Record<typeof type, [PayTagCadence, string, PayTagAnchorType]> = {
    monthly: ['MONTHLY', 'LIVING', 'START'],
    meal: ['MONTHLY', 'MEAL', 'PROMOTION'],
    once: ['ONCE', 'BONUS', 'START'],
    six: ['EVERY_6_MONTHS', 'BONUS', 'START'],
    steps: ['INSTALLMENTS', 'RELOCATION', 'RELOCATION'],
    raise: ['ONCE', 'SALARY', 'START'],
  };
  const [cadence, group, anchorType] = defaults[type];
  return {
    type, cadence, group, anchorType,
    name: '', description: '', currency: 'VND', amount: '', multiple: false, rates: [],
    kind: type === 'raise' ? 'PERMANENT' : 'TEMPORARY',
    applyCutoff: type !== 'steps', halfIfAfterCutoff: false, startAfterMonths: '0',
    installments: [{ monthsAfterAnchor: '', amount: '' }, { monthsAfterAnchor: '', amount: '' }],
  };
}

export function tagDraft(tag: PayTag, copyName?: string): Draft {
  const defaults = newDraft(tagType(tag));
  const rates = tag.rates ?? [];
  if (isYearEndType(defaults.type)) {
    const tiers = defaults.type === 'redEnvelope'
      ? [...rates].sort((a, b) => Number(a.key.slice(5)) - Number(b.key.slice(5)))
      : [];
    return {
      ...defaults, name: tag.name, description: tag.description ?? '', rates: tiers,
      amount: tiers[0]?.amount ?? '0',
    };
  }
  return {
    ...defaults,
    name: copyName ?? tag.name,
    description: tag.description ?? '',
    group: tag.group || 'OTHER',
    // An older tag may use server-side date defaults. Don't silently replace them on PATCH.
    anchorType: defaults.type === 'meal' ? 'PROMOTION' : tag.anchorType ?? (copyName ? defaults.anchorType : undefined),
    currency: tag.currency || defaults.currency,
    cadence: tag.cadence,
    kind: tag.kind,
    applyCutoff: tag.applyCutoff ?? defaults.applyCutoff,
    startAfterMonths: String(tag.startAfterMonths ?? 0),
    halfIfAfterCutoff: tag.halfIfAfterCutoff ?? false,
    amount: tag.amount ?? '',
    multiple: rates.length > 0,
    rates,
    installments: tag.installments?.length
      ? tag.installments.map((row) => ({ ...row, monthsAfterAnchor: String(row.monthsAfterAnchor) }))
      : defaults.installments,
  };
}

export function addRate(rates: Rate[], amount = ''): Rate[] {
  let n = rates.length + 1;
  while (rates.some((rate) => rate.key === `R${n}`)) n++;
  return [...rates, { key: `R${n}`, label: '', amount }];
}

export function fold(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

const validMoney = (value: string) => /^\d{1,15}(\.\d{1,4})?$/.test(value.trim()) && Number(value) > 0;
const validMonths = (value: string) => /^\d{1,3}$/.test(value) && Number(value) <= maxMonths;

export function ruleIssue(form: Draft) {
  if (form.type === 'thirteenth') return;
  if (form.type === 'redEnvelope') {
    if (!form.rates.length || form.rates.length > maxTenure ||
        form.rates.some((row, i) => row.key !== `YEAR_${i + 1}` || !row.label.trim() || row.label.trim().length > 80)) return 'tenure';
    if (form.rates.some((row) => !/^[1-9]\d{0,14}$/.test(row.amount))) return 'vnd';
    return;
  }
  if (form.cadence === 'MONTHLY' && form.type !== 'meal' && !validMonths(form.startAfterMonths)) return 'months';
  if (form.type === 'steps') {
    const steps = form.installments;
    if (steps.length < 1 || steps.length > maxSteps) return 'count';
    if (steps.some((row) => !validMonths(row.monthsAfterAnchor))) return 'months';
    if (new Set(steps.map((row) => Number(row.monthsAfterAnchor))).size !== steps.length) return 'repeatMonth';
    if (steps.some((row) => !validMoney(row.amount))) return 'amount';
  } else if (form.multiple) {
    if (!form.rates.length || form.rates.length > 20 || form.rates.some((row) => !row.label.trim() || row.label.trim().length > 80)) return 'rate';
    if (new Set(form.rates.map((row) => fold(row.label))).size !== form.rates.length) return 'repeatRate';
    if (form.rates.some((row) => !validMoney(row.amount))) return 'amount';
  } else if (!validMoney(form.amount)) return 'amount';
}

export function draftIssue(form: Draft, catalog: PayTag[], editingId?: string) {
  if (isYearEndType(form.type) && catalog.some((tag) => (!editingId || tag.id !== editingId) && tagType(tag) === form.type)) return 'existing';
  const name = form.name.trim();
  if (name.length < 2 || name.length > 80) return 'name';
  if (catalog.some((tag) => tag.id !== editingId && fold(tag.name) === fold(name))) return 'duplicate';
  if (form.description.length > 500) return 'description';
  return ruleIssue(form);
}

export function payload(form: Draft): PayTagInput {
  if (isYearEndType(form.type)) {
    const rates = form.type === 'redEnvelope' ? form.rates.map(({ key, label, amount }) => ({ key, label, amount })) : [];
    return {
      ...yearEndTerms(form.type), name: form.name.trim(), description: form.description.trim(),
      settlement: yearEndSettlements[form.type], amount: rates[0]?.amount ?? '0', rates,
    };
  }
  const common = {
    name: form.name.trim(),
    description: form.description.trim(),
    group: form.group,
    ...(form.anchorType && { anchorType: form.anchorType }),
    currency: form.currency,
    kind: form.kind,
    cadence: form.cadence,
    settlement: form.type === 'meal' ? 'MEAL' : 'STANDARD',
    applyCutoff: form.applyCutoff,
    halfIfAfterCutoff: form.halfIfAfterCutoff,
    startAfterMonths: Number(form.startAfterMonths),
  } as const;
  if (form.type === 'steps') {
    return {
      ...common,
      installments: form.installments
        .map((row) => ({ monthsAfterAnchor: Number(row.monthsAfterAnchor), amount: row.amount.trim() }))
        .sort((a, b) => a.monthsAfterAnchor - b.monthsAfterAnchor),
    };
  }
  const rates = form.multiple
    ? form.rates.map(({ key, label, amount }) => ({ key, label: label.trim(), amount: amount.trim() }))
    : [];
  return { ...common, amount: rates[0]?.amount ?? form.amount.trim(), rates };
}

export function previewRows(form: Draft, anchorOn: string, rateKey: string) {
  // Year-end calculations require employee-specific data, not the regular schedule.
  if (isYearEndType(form.type)) return [];
  const month = periodToIndex(anchorOn.slice(0, 7));
  if (month === null || !isRealIsoDay(anchorOn) || ruleIssue(form)) return [];
  const body = payload(form);
  const tag: ScheduleTag = { ...body, id: 'preview', enabled: true, amount: body.amount ?? null };
  // Let the schedule choose due periods, then ask payroll for the effective (possibly cumulative) amounts.
  const periods = form.type === 'meal'
    ? [month, month + 1]
    : payTagEvents(tag, anchorOn, month + maxMonths + 2)
        .slice(0, form.type === 'steps' ? maxSteps : 2)
        .map((event) => event.index);
  return periods.map((index) => {
    const period = indexToPeriod(index);
    const payroll = computePayTagPayroll({
      period, tags: [tag], assignments: [{ tagId: tag.id, anchorOn, rateKey }],
    });
    return { period, amount: payroll.raiseTotal + payroll.allowanceTotal };
  });
}
