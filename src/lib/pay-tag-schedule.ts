/**
 * Lịch tính thẻ chế độ lương theo kỳ (YYYY-MM).
 *
 * Mốc cắt kỳ (mặc định ngày 15) giống quy tắc thưởng/phát sinh: ngày neo <= mốc thì tính từ
 * chính tháng đó, sau mốc thì lùi sang tháng sau.
 *
 * - MONTHLY: mỗi kỳ, từ kỳ bắt đầu.
 * - EVERY_6_MONTHS: kỳ bắt đầu + 6, +12, ... (không trả ở kỳ bắt đầu).
 * - INSTALLMENTS: tháng của ngày neo + số tháng của từng đợt, trả ngày 15 nên nằm đúng tháng đó.
 *
 * TEMPORARY: khoản trả riêng đúng kỳ có lần nhận.
 * PERMANENT: mỗi lần nhận cộng dồn vào lương và giữ lại từ kỳ đó trở đi.
 */

export interface ScheduleTag {
  id: string;
  name: string;
  amount: string | null;
  kind: 'TEMPORARY' | 'PERMANENT';
  cadence: 'MONTHLY' | 'EVERY_6_MONTHS' | 'INSTALLMENTS';
  enabled: boolean;
  installments?: Array<{ monthsAfterAnchor: number; amount: string }>;
}

export interface ScheduleAssignment {
  tagId: string;
  anchorOn: string;
}

export interface PayTagEvent {
  /** Chỉ số kỳ: năm × 12 + (tháng − 1). */
  index: number;
  amount: number;
}

export const DEFAULT_CUTOFF_DAY = 15;
const MAX_EVENTS = 600;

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

/** Các lần nhận đến hết kỳ `untilIndex`, theo thứ tự thời gian. */
export function payTagEvents(
  tag: ScheduleTag,
  anchorOn: string,
  untilIndex: number,
  cutoffDay = DEFAULT_CUTOFF_DAY,
): PayTagEvent[] {
  const anchor = parseAnchor(anchorOn);
  if (!anchor) return [];
  const start = anchor.day <= cutoffDay ? anchor.monthIndex : anchor.monthIndex + 1;
  const events: PayTagEvent[] = [];

  if (tag.cadence === 'INSTALLMENTS') {
    for (const step of tag.installments ?? []) {
      const index = anchor.monthIndex + step.monthsAfterAnchor;
      if (index <= untilIndex) events.push({ index, amount: toAmount(step.amount) });
    }
    return events.sort((a, b) => a.index - b.index);
  }

  const amount = toAmount(tag.amount);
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
  /** Khoản tạm thời đến hạn đúng kỳ này. */
  allowanceTotal: number;
  allowanceLines: Array<{ tagId: string; name: string; amount: number }>;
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
  if (terminated != null && periodIndex > terminated) return result;

  const cutoffDay = input.cutoffDay ?? DEFAULT_CUTOFF_DAY;
  const byId = new Map(input.tags.map((tag) => [tag.id, tag]));

  const raiseEvents: Array<PayTagEvent & { tagId: string; name: string }> = [];
  for (const assignment of input.assignments) {
    const tag = byId.get(assignment.tagId);
    if (!tag || !tag.enabled) continue;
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

  if (tag.cadence === 'INSTALLMENTS') {
    const upcoming = (tag.installments ?? [])
      .map((step) => anchor.monthIndex + step.monthsAfterAnchor)
      .filter((index) => index >= from)
      .sort((a, b) => a - b)[0];
    return upcoming == null ? null : indexToPeriod(upcoming);
  }

  const start = anchor.day <= cutoffDay ? anchor.monthIndex : anchor.monthIndex + 1;
  if (tag.cadence === 'MONTHLY') return indexToPeriod(Math.max(start, from));

  let index = start + 6;
  while (index < from) index += 6;
  return indexToPeriod(index);
}
