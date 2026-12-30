import { isRealIsoDay } from './pay-tag-bulk';

export const YEAR_END_PERIOD = '2026-12';
export const YEAR_END_CUTOFF = '2026-12-31';
export type YearEndSettlement = 'THIRTEENTH_2026' | 'RED_ENVELOPE_2026';

export function isYearEnd(value?: string | null): value is YearEndSettlement {
  return value === 'THIRTEENTH_2026' || value === 'RED_ENVELOPE_2026';
}

export interface YearEndResult {
  days: number;
  tenure: number;
  basis: string;
  amount: number;
  rateKey: string;
  error:
    '' | 'missing' | 'invalid' | 'before' | 'yearEndLate' | 'yearEndShort' | 'yearEndBasis' | 'yearEndTier';
}

/** Calendar days, inclusive of both endpoints. The two schemes use different start dates. */
export function calculateYearEnd(input: {
  settlement: YearEndSettlement;
  hiredOn: string;
  anchorOn: string;
  basis?: string;
  rates?: ReadonlyArray<{ key: string; amount: string }>;
}): YearEndResult {
  const { settlement, hiredOn, anchorOn } = input;
  const salary = settlement === 'THIRTEENTH_2026';
  const tenure = isRealIsoDay(hiredOn) ? 2027 - Number(hiredOn.slice(0, 4)) : 0;
  const rateKey = salary ? '' : `YEAR_${tenure}`;
  const basis =
    (salary ? input.basis : input.rates?.find((rate) => rate.key === rateKey)?.amount)?.trim() ?? '';
  const result = { days: 0, tenure, rateKey, basis, amount: 0 };
  if (!anchorOn || !hiredOn) return { ...result, error: 'missing' };
  if (!isRealIsoDay(hiredOn) || !isRealIsoDay(anchorOn)) return { ...result, error: 'invalid' };
  if (anchorOn < hiredOn) return { ...result, error: 'before' };
  if (anchorOn > YEAR_END_CUTOFF) return { ...result, error: 'yearEndLate' };
  const from = salary ? anchorOn : hiredOn;
  const start = from < '2026-01-01' ? '2026-01-01' : from;
  result.days = (Date.UTC(2027, 0, 1) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000;
  if (salary && result.days < 90) return { ...result, error: 'yearEndShort' };
  if (!/^[1-9]\d{0,14}$/.test(basis)) {
    return { ...result, error: salary ? 'yearEndBasis' : 'yearEndTier' };
  }
  // Round only the final VND amount, even when the intermediate product exceeds MAX_SAFE_INTEGER.
  const amount = Number((BigInt(basis) * BigInt(result.days) + 182n) / 365n);
  return { ...result, amount, error: '' };
}
