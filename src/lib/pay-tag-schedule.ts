/**
 * Lịch tính thẻ chế độ lương theo kỳ (YYYY-MM).
 *
 * Mốc cắt kỳ (mặc định ngày 15) giống quy tắc thưởng/phát sinh: ngày neo <= mốc thì tính từ
 * chính tháng đó, sau mốc thì lùi sang tháng sau.
 *
 * - MONTHLY: mỗi kỳ, từ kỳ bắt đầu.
 * - EVERY_6_MONTHS: kỳ bắt đầu + 6, +12, ... (không trả ở kỳ bắt đầu).
 * - INSTALLMENTS: tháng của ngày neo + số tháng của từng đợt, trả ngày 15 nên nằm đúng tháng đó.
 * - Thẻ có settlement MEAL: tháng chuẩn 30 ngày. Hưởng từ đúng ngày lên chức, gồm ngày đó.
 *   Ngày 15 trả nốt số ngày tháng trước và ứng đủ tháng đang chạy. Xuống chức hoặc nghỉ
 *   sau ngày 15 thì tháng lương sau thu lại số ngày đã ứng.
 *
 * TEMPORARY: khoản trả riêng đúng kỳ có lần nhận.
 * PERMANENT: mỗi lần nhận cộng dồn vào lương và giữ lại từ kỳ đó trở đi.
 */

export interface ScheduleTag {
  id: string;
  code?: string;
  name: string;
  amount: string | null;
  kind: 'TEMPORARY' | 'PERMANENT';
  cadence: 'MONTHLY' | 'EVERY_6_MONTHS' | 'INSTALLMENTS';
  /** MEAL = tiền cơm theo ngày. Không có thì trả đủ số trên thẻ. */
  settlement?: 'STANDARD' | 'MEAL' | null;
  enabled: boolean;
  installments?: Array<{ monthsAfterAnchor: number; amount: string }>;
}

export interface ScheduleAssignment {
  tagId: string;
  anchorOn: string;
  /** Ngày xuống chức. Nghỉ việc lấy ngày sớm hơn giữa mốc này và terminatedAt. */
  endedOn?: string | null;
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
  for (const assignment of input.assignments) {
    const tag = byId.get(assignment.tagId);
    if (!tag || !tag.enabled) continue;
    if (isMealPayTag(tag)) {
      const settlement = mealPayroll(
        toAmount(tag.amount),
        periodIndex,
        assignment.anchorOn,
        mealEndOn(assignment.endedOn, input.terminatedAt),
        cutoffDay,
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

/** Tháng cơm luôn 30 ngày, không theo số ngày lịch. */
export const MEAL_DAYS = 30;

/** Chỉ thẻ được chọn cách tính tiền cơm. Tên và mã thẻ không quyết định. */
export function isMealPayTag(tag: { settlement?: string | null }): boolean {
  return tag.settlement === 'MEAL';
}

function mealEndOn(endedOn?: string | null, terminatedAt?: string | null): string | null {
  const days = [endedOn, terminatedAt]
    .map((value) => value?.slice(0, 10) ?? '')
    .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
  if (days.length === 0) return null;
  return days.sort()[0];
}

/**
 * Số ngày được ăn trong tháng: từ đúng ngày lên chức đến hết ngày xuống chức, trần 30.
 * Lên chức ngày 1 → 30 ngày. Lên chức ngày 20 → 11 ngày. Nghỉ ngày 20 → giữ 20 ngày.
 */
function mealEntitledDays(
  monthIndex: number,
  anchor: { monthIndex: number; day: number },
  ended: { monthIndex: number; day: number } | null,
): number {
  if (anchor.monthIndex > monthIndex) return 0;
  if (ended && ended.monthIndex < monthIndex) return 0;
  const startDay = anchor.monthIndex === monthIndex ? anchor.day : 1;
  const endDay =
    ended && ended.monthIndex === monthIndex ? Math.min(MEAL_DAYS, ended.day) : MEAL_DAYS;
  if (endDay < startDay) return 0;
  return endDay - startDay + 1;
}

/**
 * Phần tiền cơm của chính tháng này mà kỳ lương ngày 15 đã chi.
 * Lên chức sau ngày 15 thì kỳ này chưa chi, để tháng sau trả nốt.
 * Đã nghỉ trước ngày 15 thì chỉ chi đúng số ngày, không ứng.
 * Còn đang hưởng vào ngày 15 thì ứng đủ 30 ngày (kể cả ngày lên chức nếu việc xảy ra trước ngày 15).
 */
function mealPrepaidDays(
  monthIndex: number,
  anchor: { monthIndex: number; day: number },
  ended: { monthIndex: number; day: number } | null,
  cutoffDay: number,
): number {
  if (anchor.monthIndex > monthIndex) return 0;
  if (ended && ended.monthIndex < monthIndex) return 0;
  if (anchor.monthIndex === monthIndex && anchor.day > cutoffDay) return 0;
  if (ended && ended.monthIndex === monthIndex && ended.day < cutoffDay) {
    return mealEntitledDays(monthIndex, anchor, ended);
  }
  if (anchor.monthIndex === monthIndex) return Math.max(0, MEAL_DAYS - anchor.day + 1);
  return MEAL_DAYS;
}

function mealPayroll(
  monthly: number,
  periodIndex: number,
  anchorOn: string,
  endedOn: string | null,
  cutoffDay: number,
): { amount: number; note: string } | null {
  const anchor = parseAnchor(anchorOn);
  if (!anchor || monthly === 0) return null;
  const ended = endedOn ? parseAnchor(endedOn) : null;
  const prev = periodIndex - 1;
  const prepay = mealPrepaidDays(periodIndex, anchor, ended, cutoffDay);
  const adjust =
    mealEntitledDays(prev, anchor, ended) - mealPrepaidDays(prev, anchor, ended, cutoffDay);
  const days = prepay + adjust;
  if (days === 0) return null;
  const amount = Math.round((monthly * days) / MEAL_DAYS);
  if (amount === 0) return null;
  const bits: string[] = [];
  if (adjust > 0) bits.push(`${adjust} ngày ${indexToPeriod(prev)}`);
  if (adjust < 0) bits.push(`trả ${-adjust} ngày ${indexToPeriod(prev)}`);
  if (prepay > 0) bits.push(`${prepay} ngày ${indexToPeriod(periodIndex)}`);
  return { amount, note: bits.join(' + ') };
}
