/**
 * Lịch tính thẻ chế độ lương theo kỳ (YYYY-MM).
 *
 * Mốc cắt kỳ (mặc định ngày 15) giống quy tắc thưởng/phát sinh: ngày neo <= mốc thì tính từ
 * chính tháng đó, sau mốc thì lùi sang tháng sau.
 *
 * - MONTHLY: mỗi kỳ, từ kỳ bắt đầu. startAfterMonths cộng thêm trước lần đầu.
 * - EVERY_6_MONTHS: kỳ bắt đầu + 6, +12, ... (không trả ở kỳ bắt đầu).
 * - INSTALLMENTS: tháng neo + số tháng của từng đợt. 0 là chính tháng neo. Bật ngày 15 thì lùi một tháng nếu ngày neo sau 15.
 * - ONCE: một lần ở kỳ bắt đầu. halfIfAfterCutoff thì sau ngày 15 nhận một nửa, tháng sau đủ.
 * - Thẻ có settlement MEAL: tháng lên chức không trả trên thẻ; phần bù lấy trên đơn thưởng.
 *   Từ tháng sau trả đủ mức tháng. Xuống cấp không tự trừ.
 *
 * TEMPORARY: khoản trả riêng đúng kỳ có lần nhận.
 * PERMANENT: mỗi lần nhận cộng dồn vào lương và giữ lại từ kỳ đó trở đi.
 */

import type { PayTagSettlement, YearEndSnapshot } from '@/types/api';
import { isYearEnd, YEAR_END_CUTOFF, YEAR_END_PERIOD } from './year-end-pay';

export interface ScheduleTag {
  id: string;
  code?: string;
  name: string;
  amount: string | null;
  kind: 'TEMPORARY' | 'PERMANENT';
  cadence: 'MONTHLY' | 'EVERY_6_MONTHS' | 'INSTALLMENTS' | 'ONCE';
  settlement?: PayTagSettlement | null;
  /** Thiếu thì mỗi tháng và mỗi 6 tháng theo ngày 15; chia nhiều lần thì không. */
  applyCutoff?: boolean | null;
  /** Chỉ mỗi tháng: cộng thêm bấy nhiêu tháng sau mốc ngày 15 rồi mới bắt đầu. */
  startAfterMonths?: number | null;
  /** Một lần, vĩnh viễn: sau ngày 15 nhận 50% tháng neo, tháng sau đủ. */
  halfIfAfterCutoff?: boolean | null;
  enabled: boolean;
  installments?: Array<{ monthsAfterAnchor: number; amount: string }>;
  rates?: Array<{ key: string; label: string; amount: string }>;
}

export interface ScheduleAssignment extends YearEndSnapshot {
  tagId: string;
  anchorOn: string;
  /** Ngày xuống chức. Nghỉ việc lấy ngày sớm hơn giữa mốc này và terminatedAt. */
  endedOn?: string | null;
  /** Mức đã chọn lúc gắn. Thẻ có nhiều mức thì thiếu khóa này không được tính. */
  rateKey?: string | null;
}

export interface PayTagEvent {
  /** Chỉ số kỳ: năm × 12 + (tháng − 1). */
  index: number;
  amount: number;
}

export const DEFAULT_CUTOFF_DAY = 15;
const MAX_EVENTS = 600;

/** Kỳ lương tháng N trả ngày 15 tháng N+1. Mốc chốt chỉ quyết định kỳ, không đổi ngày trả. */
export function payTagReceiptDate(period: string): string | null {
  const index = periodToIndex(period);
  return index === null ? null : `${indexToPeriod(index + 1)}-15`;
}

export function periodToIndex(period: string): number | null {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return Number(match[1]) * 12 + month - 1;
}

export function indexToPeriod(index: number): string {
  const year = Math.floor(index / 12);
  return `${year}-${String((index % 12) + 1).padStart(2, '0')}`;
}

function parseAnchor(anchorOn: string): { monthIndex: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(anchorOn);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { monthIndex: Number(match[1]) * 12 + month - 1, day: Number(match[3]) };
}

function toAmount(value: string | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Thẻ nhiều mức chỉ tính khi đã chọn đúng mức của người này. Không có mức thì dùng số trên thẻ. */
function tagForAssignment(tag: ScheduleTag, assignment: ScheduleAssignment): ScheduleTag | null {
  const rates = tag.rates ?? [];
  if (rates.length === 0) return tag;
  const rate = rates.find((item) => item.key === assignment.rateKey);
  if (!rate) return null;
  return { ...tag, amount: rate.amount, name: `${tag.name} · ${rate.label}` };
}

function usesCutoff(tag: ScheduleTag): boolean {
  if (typeof tag.applyCutoff === 'boolean') return tag.applyCutoff;
  return tag.cadence !== 'INSTALLMENTS';
}

function cutoffShift(tag: ScheduleTag, anchorDay: number, cutoffDay: number): number {
  if (isYearEnd(tag.settlement)) return 0;
  if (tag.cadence === 'ONCE' && tag.halfIfAfterCutoff) return 0;
  return usesCutoff(tag) && anchorDay > cutoffDay ? 1 : 0;
}

/** Các lần nhận đến hết kỳ `untilIndex`, theo thứ tự thời gian. */
export function payTagEvents(
  tag: ScheduleTag,
  anchorOn: string,
  untilIndex: number,
  cutoffDay = DEFAULT_CUTOFF_DAY,
): PayTagEvent[] {
  const anchor = parseAnchor(anchorOn);
  if (!anchor) return [];
  // Annual awards require an individual snapshot, never the catalog's reference amount.
  if (isYearEnd(tag.settlement)) return [];
  const amount = toAmount(tag.amount);
  const shift = cutoffShift(tag, anchor.day, cutoffDay);
  const events: PayTagEvent[] = [];

  if (tag.cadence === 'INSTALLMENTS') {
    for (const step of tag.installments ?? []) {
      const index = anchor.monthIndex + step.monthsAfterAnchor + shift;
      if (index <= untilIndex) events.push({ index, amount: toAmount(step.amount) });
    }
    return events.sort((a, b) => a.index - b.index);
  }

  if (tag.cadence === 'ONCE') {
    if (tag.halfIfAfterCutoff && anchor.day > cutoffDay) {
      const half = Math.round(amount / 2);
      if (anchor.monthIndex <= untilIndex) events.push({ index: anchor.monthIndex, amount: half });
      if (tag.kind === 'PERMANENT' && anchor.monthIndex + 1 <= untilIndex) {
        events.push({ index: anchor.monthIndex + 1, amount: amount - half });
      }
      return events;
    }
    const index = anchor.monthIndex + shift;
    if (index <= untilIndex) events.push({ index, amount });
    return events;
  }

  const delay =
    tag.cadence === 'MONTHLY' ? Math.max(0, Math.floor(tag.startAfterMonths ?? 0)) : 0;
  const start = anchor.monthIndex + shift + delay;
  const stride = tag.cadence === 'MONTHLY' ? 1 : 6;
  const first = tag.cadence === 'MONTHLY' ? start : start + 6;
  for (let index = first; index <= untilIndex && events.length < MAX_EVENTS; index += stride) {
    events.push({ index, amount });
  }
  return events;
}

export interface PayTagPayroll {
  /** Tổng tăng lương vĩnh viễn đã cộng dồn đến kỳ này, sau khi đã cắt theo mức max. */
  raiseTotal: number;
  raiseLines: Array<{ tagId: string; name: string; amount: number; times: number }>;
  /** Khoản tạm thời đến hạn đúng kỳ này. note là diễn giải ngày (thẻ cơm). */
  allowanceTotal: number;
  allowanceLines: Array<{ tagId: string; name: string; amount: number; note?: string }>;
  /** Lương đã chạm mức tăng max (raiseMax), các thẻ tăng lương không cộng thêm nữa. */
  capReached: boolean;
}

export function computePayTagPayroll(input: {
  period: string;
  assignments: ScheduleAssignment[];
  tags: ScheduleTag[];
  cutoffDay?: number;
  /** Nghỉ việc trong tháng nào thì không tính các kỳ sau tháng đó. */
  terminatedAt?: string | null;
  /** Lương cơ bản hiện tại trên hồ sơ, điểm xuất phát để so với mức max. */
  baseSalary?: number | null;
  /** Tăng max bao nhiêu thì dừng: lương (cơ bản + tăng vĩnh viễn) không vượt quá mức này. */
  raiseMax?: number | null;
}): PayTagPayroll {
  const result: PayTagPayroll = {
    raiseTotal: 0,
    raiseLines: [],
    allowanceTotal: 0,
    allowanceLines: [],
    capReached: false,
  };
  const periodIndex = periodToIndex(input.period);
  if (periodIndex == null) return result;
  const terminated = input.terminatedAt ? periodToIndex(input.terminatedAt.slice(0, 7)) : null;
  const closed = terminated != null && periodIndex > terminated;

  const cutoffDay = input.cutoffDay ?? DEFAULT_CUTOFF_DAY;
  const byId = new Map(input.tags.map((tag) => [tag.id, tag]));

  const raiseEvents: Array<PayTagEvent & { tagId: string; name: string }> = [];
  const yearEndPaid = new Set<string>();
  for (const assignment of input.assignments) {
    const catalogTag = byId.get(assignment.tagId);
    if (catalogTag && isYearEnd(catalogTag.settlement)) {
      if (!catalogTag.enabled || closed || input.period !== YEAR_END_PERIOD || yearEndPaid.has(catalogTag.settlement)) continue;
      const amount = Number(assignment.yearEndAmount);
      if (!Number.isSafeInteger(amount) || amount <= 0) continue;
      yearEndPaid.add(catalogTag.settlement);
      result.allowanceTotal += amount;
      result.allowanceLines.push({ tagId: catalogTag.id, name: catalogTag.name, amount });
      continue;
    }
    const tag = catalogTag ? tagForAssignment(catalogTag, assignment) : null;
    if (!tag || !tag.enabled) continue;
    if (isMealPayTag(tag)) {
      const settlement = mealPayroll(
        toAmount(tag.amount),
        periodIndex,
        assignment.anchorOn,
        mealEndOn(assignment.endedOn, input.terminatedAt),
        cutoffDay,
        assignment.endedOn,
      );
      if (!settlement) continue;
      result.allowanceTotal += settlement.amount;
      result.allowanceLines.push({
        tagId: tag.id,
        name: tag.name,
        amount: settlement.amount,
        note: settlement.note,
      });
      continue;
    }
    if (closed) continue;
    const events = payTagEvents(tag, assignment.anchorOn, periodIndex, cutoffDay);

    if (tag.kind === 'PERMANENT') {
      for (const event of events) {
        raiseEvents.push({ ...event, tagId: tag.id, name: tag.name });
      }
      continue;
    }

    const amount = events
      .filter((event) => event.index === periodIndex)
      .reduce((sum, event) => sum + event.amount, 0);
    if (amount === 0) continue;
    result.allowanceTotal += amount;
    result.allowanceLines.push({ tagId: tag.id, name: tag.name, amount });
  }

  // Cộng các lần tăng theo thứ tự thời gian, dừng khi lương chạm mức max.
  const cap = input.raiseMax != null && input.raiseMax > 0 ? input.raiseMax : null;
  const base = input.baseSalary != null && input.baseSalary > 0 ? input.baseSalary : 0;
  const perTag = new Map<string, { tagId: string; name: string; amount: number; times: number }>();
  raiseEvents.sort((a, b) => a.index - b.index);
  for (const event of raiseEvents) {
    const room = cap == null ? event.amount : Math.max(0, cap - base - result.raiseTotal);
    const applied = Math.min(event.amount, room);
    if (applied <= 0) continue;
    result.raiseTotal += applied;
    const line = perTag.get(event.tagId) ?? { tagId: event.tagId, name: event.name, amount: 0, times: 0 };
    line.amount += applied;
    line.times += 1;
    perTag.set(event.tagId, line);
  }
  result.raiseLines = [...perTag.values()];
  result.capReached = cap != null && base + result.raiseTotal >= cap;
  return result;
}

/** Explain the first scheduled period using the same cutoff rules as payroll. */
export function firstPayTagSchedule(tag: ScheduleTag, start: string, cutoffDay = DEFAULT_CUTOFF_DAY) {
  const anchor = parseAnchor(start);
  const period = nextPayTagPeriod(tag, start, start.slice(0, 7), cutoffDay);
  if (!anchor || !period) return null;
  const index = periodToIndex(period);
  const date = payTagReceiptDate(period);
  if (index === null || !date) return null;
  const shift = cutoffShift(tag, anchor.day, cutoffDay);
  return {
    period,
    date,
    waitMonths: isYearEnd(tag.settlement) ? 0 : index - anchor.monthIndex - shift,
    shiftedAfter: shift ? cutoffDay : null,
  };
}

/** Kỳ nhận kế tiếp tính từ `fromPeriod` (gồm cả kỳ đó). null nếu đã hết lịch. */
export function nextPayTagPeriod(
  tag: ScheduleTag,
  anchorOn: string,
  fromPeriod: string,
  cutoffDay = DEFAULT_CUTOFF_DAY,
): string | null {
  const from = periodToIndex(fromPeriod);
  const anchor = parseAnchor(anchorOn);
  if (from == null || !anchor) return null;
  if (isYearEnd(tag.settlement)) {
    return fromPeriod <= YEAR_END_PERIOD && anchorOn.slice(0, 10) <= YEAR_END_CUTOFF ? YEAR_END_PERIOD : null;
  }

  const shift = cutoffShift(tag, anchor.day, cutoffDay);
  if (tag.cadence === 'INSTALLMENTS' || tag.cadence === 'ONCE') {
    const upcoming = payTagEvents(tag, anchorOn, from + 240, cutoffDay)
      .map((event) => event.index)
      .filter((index) => index >= from)
      .sort((a, b) => a - b)[0];
    return upcoming == null ? null : indexToPeriod(upcoming);
  }

  const delay = tag.cadence === 'MONTHLY' ? Math.max(0, Math.floor(tag.startAfterMonths ?? 0)) : 0;
  const start = isMealPayTag(tag) ? anchor.monthIndex + 1 : anchor.monthIndex + shift + delay;
  if (tag.cadence === 'MONTHLY') return indexToPeriod(Math.max(start, from));

  let index = start + 6;
  while (index < from) index += 6;
  return indexToPeriod(index);
}

/** Chỉ thẻ được chọn cách tính tiền cơm. Tên và mã thẻ không quyết định. */
export function isMealPayTag(tag: { settlement?: string | null }): boolean {
  return tag.settlement === 'MEAL';
}

function daysInMonth(monthIndex: number): number {
  const year = Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function mealEndOn(endedOn?: string | null, terminatedAt?: string | null): string | null {
  const days = [endedOn, terminatedAt]
    .map((value) => value?.slice(0, 10) ?? '')
    .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
  if (days.length === 0) return null;
  return days.sort()[0];
}

/**
 * Số ngày được ăn trên thẻ cơm. Tháng lên chức = 0 vì phần bù lấy trên đơn thưởng.
 * Từ tháng sau trả đủ tháng, hoặc đến ngày kết thúc.
 */
function mealEntitledDays(
  monthIndex: number,
  anchor: { monthIndex: number; day: number },
  ended: { monthIndex: number; day: number } | null,
): number {
  if (anchor.monthIndex >= monthIndex) return 0;
  if (ended && ended.monthIndex < monthIndex) return 0;
  const length = daysInMonth(monthIndex);
  const endDay = ended && ended.monthIndex === monthIndex ? Math.min(length, ended.day) : length;
  if (endDay < 1) return 0;
  return endDay;
}

/**
 * Số ngày đã ghi vào kỳ lương của chính tháng này.
 * Tháng lên chức không ghi trên thẻ.
 * Đã kết thúc trước ngày 15 thì chỉ ghi đến ngày đó.
 * Đã chi cả tháng rồi mới nghỉ sau ngày 15: kỳ này giữ phần đã chi, kỳ sau mới thu lại nếu là nghỉ việc.
 */
function mealPaidDays(
  monthIndex: number,
  anchor: { monthIndex: number; day: number },
  ended: { monthIndex: number; day: number } | null,
  cutoffDay: number,
): number {
  if (anchor.monthIndex >= monthIndex) return 0;
  if (ended && ended.monthIndex < monthIndex) return 0;
  if (ended && ended.monthIndex === monthIndex && ended.day < cutoffDay) {
    return mealEntitledDays(monthIndex, anchor, ended);
  }
  const length = daysInMonth(monthIndex);
  if (ended && ended.monthIndex === monthIndex && ended.day >= cutoffDay) {
    return length;
  }
  return mealEntitledDays(monthIndex, anchor, ended);
}

function mealAmount(monthly: number, days: number, monthIndex: number): number {
  if (days === 0) return 0;
  return Math.round((monthly * days) / daysInMonth(monthIndex));
}

function mealPayroll(
  monthly: number,
  periodIndex: number,
  anchorOn: string,
  endedOn: string | null,
  cutoffDay: number,
  demotedOn?: string | null,
): { amount: number; note: string } | null {
  const anchor = parseAnchor(anchorOn);
  if (!anchor || monthly === 0) return null;
  const ended = endedOn ? parseAnchor(endedOn) : null;
  const demoted = demotedOn ? parseAnchor(demotedOn) : null;
  const prev = periodIndex - 1;
  const paid = mealPaidDays(periodIndex, anchor, ended, cutoffDay);
  let adjust = mealEntitledDays(prev, anchor, ended) - mealPaidDays(prev, anchor, ended, cutoffDay);
  // Xuống cấp không tự trừ. Phần đã chi thu hồi bằng đơn riêng.
  const demotionIsTheEnd =
    demoted != null &&
    (ended == null ||
      demoted.monthIndex < ended.monthIndex ||
      (demoted.monthIndex === ended.monthIndex && demoted.day <= ended.day));
  if (adjust < 0 && demotionIsTheEnd) adjust = 0;
  if (paid === 0 && adjust === 0) return null;
  const amount = mealAmount(monthly, paid, periodIndex) + mealAmount(monthly, adjust, prev);
  if (amount === 0) return null;
  const bits: string[] = [];
  if (adjust > 0) bits.push(`${adjust} ngày ${indexToPeriod(prev)}`);
  if (adjust < 0) bits.push(`trả ${-adjust} ngày ${indexToPeriod(prev)}`);
  if (paid > 0) bits.push(`${paid} ngày ${indexToPeriod(periodIndex)}`);
  return { amount, note: bits.join(' + ') };
}
