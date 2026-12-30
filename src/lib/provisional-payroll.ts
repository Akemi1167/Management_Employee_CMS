/**
 * Lương tạm theo kỳ: cộng amount trên đơn + lương CB hồ sơ.
 * OT không có tiền trên Base → quy đổi từ giờ/ngày theo đơn giá tạm:
 *   đơn giá giờ = lương CB ÷ ngày chuẩn ÷ giờ/ngày
 *   đơn giá ngày = lương CB ÷ ngày chuẩn
 */

export type ProvisionalPayItemInput = {
  payItemTypeCode?: string | null;
  status?: string | null;
  duplicateOfId?: string | null;
  period?: string | null;
  occurredOn?: string | null;
  amount?: string | null;
  currency?: string | null;
  hours?: string | null;
  reason?: string | null;
};

export type ProvisionalHolidayInput = {
  date: string;
  name?: string;
  overtimeMultiplier: number;
  enabled?: boolean;
};

export type ProvisionalPayrollInput = {
  period: string;
  /** Lương CB trên hồ sơ — dùng khi kỳ không có item BASE_SALARY có amount. */
  baseSalary: string | number | null | undefined;
  salaryCurrency?: string | null;
  fxRate?: number | null;
  items: ProvisionalPayItemInput[];
  /** Gio lam / ngay (policy). Mac dinh 9. */
  workHoursPerDay?: number | null;
  /** Ngay chuan chia luong CB. Mac dinh so ngay lich cua ky. */
  standardWorkingDays?: number | null;
  /** Danh sach ngay nghi le & he so nhan OT (vd. 3 = 300%). */
  holidays?: ProvisionalHolidayInput[];
  /** Tang luong vinh vien tu the, da cong don den ky nay. Tinh vao don gia OT. */
  tagRaise?: number;
  tagRaiseLines?: Array<{ tagId: string; name: string; amount: number; times: number }>;
  /** Khoan tam thoi den han dung ky nay. */
  tagAllowanceLines?: Array<{ tagId: string; name: string; amount: number; note?: string }>;
};

export type ProvisionalPayrollLine = {
  /** Khóa duy nhất cho từng dòng (tránh trùng key React khi có nhiều thẻ cùng loại). */
  key?: string;
  code: string;
  labelKey:
    | 'base'
    | 'overtimeHour'
    | 'overtimeDay'
    | 'commission'
    | 'penalty'
    | 'otherEarning'
    | 'otherDeduction'
    | 'tagRaise'
    | 'tagAllowance';
  amount: number;
  meta?: Record<string, number | string>;
};

export type ProvisionalPayrollEstimate = {
  period: string;
  baseSalary: number;
  overtimeHours: number;
  overtimeDays: number;
  overtimeHourPay: number;
  overtimeDayPay: number;
  commission: number;
  penalty: number;
  otherEarnings: number;
  otherDeductions: number;
  tagRaise: number;
  tagAllowance: number;
  gross: number;
  /** Don gia gio OT da dung de quy doi (0 neu khong quy doi). */
  overtimeHourlyRate: number;
  overtimeDayRate: number;
  workHoursPerDay: number;
  standardWorkingDays: number;
  overtimeEstimated: boolean;
  lines: ProvisionalPayrollLine[];
};

/** Satellite hồ sơ — fan-out từ đơn lương CB, không cộng dồn vào kỳ. */
const SALARY_PROFILE_SATELLITES = new Set(['PROBATION_SALARY', 'CONFIRMATION', 'RAISE_6M']);
const DEFAULT_WORK_HOURS_PER_DAY = 9;

function toNumber(value: unknown): number {
  if (value == null || value === '') return 0;
  if (typeof value === 'object' && value && '$numberDecimal' in (value as object)) {
    const n = Number((value as { $numberDecimal: string }).$numberDecimal);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function payItemCurrency(currency: string | null | undefined): string {
  return (currency ?? '').trim().toUpperCase() || 'VND';
}

/** Đổi số tiền trên đơn sang VND theo tỷ giá kỳ. Trả null khi chưa đổi được. */
export function payItemAmountInVnd(
  amount: unknown,
  currency: string | null | undefined,
  fxRate: number | null | undefined,
): number | null {
  const value = toNumber(amount);
  const code = payItemCurrency(currency);
  if (code === 'VND' || value === 0) return value;
  if ((code !== 'USD' && code !== 'USDT') || !fxRate || !(fxRate > 0)) return null;
  return Math.round(value * fxRate);
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  return Math.round(value);
}

/** Ban ghi cu: «OT N ngay × …»; ban ghi moi: hours = N ngay. */
function overtimeDayQuantityFromItem(item: ProvisionalPayItemInput, hoursFallback: number): number {
  const fromReason = item.reason?.match(/OT\s+(\d+(?:\.\d+)?)\s+ngay/i);
  if (fromReason) {
    const n = Number(fromReason[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return hoursFallback > 0 ? hoursFallback : 0;
}

function isActiveItem(item: ProvisionalPayItemInput) {
  if (item.duplicateOfId) return false;
  const status = (item.status || '').toUpperCase();
  if (status === 'REJECTED') return false;
  return true;
}

function isOvertimeHour(code: string) {
  return code === 'OVERTIME' || code === 'OVERTIME_HOUR';
}

function isOvertimeDay(code: string) {
  return code === 'OVERTIME_DAY';
}

/** Hoa hong / thuong / li xi — cong amount tren don vao luong tam. */
function isCommission(code: string) {
  return /COMMISSION|HOA.?HONG|BONUS|THUONG|REWARD|LI.?XI/i.test(code);
}

function isPenalty(code: string) {
  return /PENALTY|FINE|PHAT/i.test(code);
}

export function calendarDaysInPeriod(period: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return 30;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Tổng hợp lương tạm. OT thiếu amount → ước từ giờ/ngày × đơn giá CB.
 */
export function estimateProvisionalPayroll(
  input: ProvisionalPayrollInput,
): ProvisionalPayrollEstimate | null {
  if (!input.period) return null;

  const rawProfileBase = toNumber(input.baseSalary);
  const salaryCurrency = (input.salaryCurrency ?? 'VND').trim().toUpperCase();
  const fxRate =
    input.fxRate != null && Number.isFinite(input.fxRate) && input.fxRate > 0 ? input.fxRate : null;
  const profileBase =
    (salaryCurrency === 'USD' || salaryCurrency === 'USDT') && rawProfileBase != null && fxRate
      ? Math.round(rawProfileBase * fxRate)
      : rawProfileBase;
  const workHoursPerDay =
    input.workHoursPerDay != null &&
    Number.isFinite(input.workHoursPerDay) &&
    input.workHoursPerDay > 0
      ? input.workHoursPerDay
      : DEFAULT_WORK_HOURS_PER_DAY;
  const standardWorkingDays =
    input.standardWorkingDays != null &&
    Number.isFinite(input.standardWorkingDays) &&
    input.standardWorkingDays > 0
      ? input.standardWorkingDays
      : calendarDaysInPeriod(input.period);

  const holidayMultipliers = new Map<string, number>();
  for (const h of input.holidays ?? []) {
    if (h.enabled === false) continue;
    const key = String(h.date || '').slice(0, 10);
    if (key && Number.isFinite(h.overtimeMultiplier) && h.overtimeMultiplier >= 1) {
      holidayMultipliers.set(key, h.overtimeMultiplier);
    }
  }

  let baseFromItems = 0;
  let overtimeHourHours = 0;
  let overtimeHourWeighted = 0;
  let overtimeDayQty = 0;
  let overtimeDayWeighted = 0;
  let overtimeHourPay = 0;
  let overtimeDayPay = 0;
  let overtimeEstimated = false;
  let unpaidLeaveWeightedDays = 0;
  let commission = 0;
  let penalty = 0;
  let otherEarnings = 0;
  let otherDeductions = 0;

  for (const item of input.items) {
    if (!isActiveItem(item)) continue;
    if (item.period && item.period !== input.period) continue;
    const code = (item.payItemTypeCode || '').toUpperCase();
    if (SALARY_PROFILE_SATELLITES.has(code)) continue;

    const hours = toNumber(item.hours);
    const dayKey = item.occurredOn ? String(item.occurredOn).slice(0, 10) : '';
    const otMultiplier = dayKey ? (holidayMultipliers.get(dayKey) ?? 1) : 1;

    if (code === 'BASE_SALARY') {
      const raw = toNumber(item.amount);
      baseFromItems += payItemAmountInVnd(raw, item.currency, fxRate) ?? raw;
      continue;
    }
    const amount = payItemAmountInVnd(item.amount, item.currency, fxRate) ?? 0;

    if (isOvertimeHour(code)) {
      if (hours > 0) {
        overtimeHourHours += hours;
        overtimeHourWeighted += hours * otMultiplier;
      }
      if (amount !== 0) overtimeHourPay += amount;
      continue;
    }
    if (isOvertimeDay(code)) {
      const days = overtimeDayQuantityFromItem(item, hours);
      if (days > 0) {
        overtimeDayQty += days;
        overtimeDayWeighted += days * otMultiplier;
      }
      if (amount !== 0) overtimeDayPay += amount;
      continue;
    }
    if (code === 'LEAVE_PAID') {
      continue;
    }
    if (code === 'LEAVE_UNPAID') {
      if (amount !== 0) {
        otherDeductions += Math.abs(amount);
      } else if (hours > 0) {
        const pctMatch = item.reason?.match(/\[(\d+(?:\.\d+)?)%\]/);
        const pct = pctMatch ? Number(pctMatch[1]) : 100;
        const factor = Number.isFinite(pct) && pct > 0 ? pct / 100 : 1;
        unpaidLeaveWeightedDays += hours * factor;
      }
      continue;
    }
    if (isCommission(code)) {
      commission += amount;
      continue;
    }
    if (isPenalty(code)) {
      penalty += Math.abs(amount);
      continue;
    }
    if (amount > 0) otherEarnings += amount;
    else if (amount < 0) otherDeductions += Math.abs(amount);
  }

  const baseSalary = baseFromItems > 0 ? baseFromItems : profileBase;
  const tagRaise = input.tagRaise ?? 0;
  const tagAllowance = (input.tagAllowanceLines ?? []).reduce((sum, line) => sum + line.amount, 0);
  // Tang luong vinh vien da nam trong luong, nen don gia OT tinh tren ca phan tang.
  const rateBase = baseSalary + tagRaise;
  const hourlyRate =
    rateBase > 0 && standardWorkingDays > 0 && workHoursPerDay > 0
      ? rateBase / standardWorkingDays / workHoursPerDay
      : 0;
  const dayRate =
    rateBase > 0 && standardWorkingDays > 0 ? rateBase / standardWorkingDays : 0;

  // Bieu OT Lark thuong khong co cot tien — quy doi so luong con thieu (co nhan he so ngay le).
  if (overtimeHourPay === 0 && overtimeHourWeighted > 0 && hourlyRate > 0) {
    overtimeHourPay = roundMoney(overtimeHourWeighted * hourlyRate);
    overtimeEstimated = true;
  }
  if (overtimeDayPay === 0 && overtimeDayWeighted > 0 && dayRate > 0) {
    overtimeDayPay = roundMoney(overtimeDayWeighted * dayRate);
    overtimeEstimated = true;
  }
  if (unpaidLeaveWeightedDays > 0 && dayRate > 0) {
    otherDeductions += roundMoney(unpaidLeaveWeightedDays * dayRate);
  }

  const overtimeHours = overtimeHourHours;
  const overtimeDays = overtimeDayQty;
  const hasMoney =
    baseSalary > 0 ||
    tagRaise !== 0 ||
    tagAllowance !== 0 ||
    overtimeHourPay !== 0 ||
    overtimeDayPay !== 0 ||
    commission !== 0 ||
    penalty !== 0 ||
    otherEarnings !== 0 ||
    otherDeductions !== 0 ||
    overtimeHours > 0 ||
    overtimeDays > 0;
  if (!hasMoney) return null;

  const gross =
    baseSalary +
    tagRaise +
    tagAllowance +
    overtimeHourPay +
    overtimeDayPay +
    commission +
    otherEarnings -
    penalty -
    otherDeductions;

  const lines: ProvisionalPayrollLine[] = [];
  if (baseSalary > 0) {
    lines.push({
      code: 'BASE_SALARY',
      labelKey: 'base',
      amount: baseSalary,
      meta: baseFromItems > 0 ? { source: 'item' } : { source: 'profile' },
    });
  }
  for (const line of input.tagRaiseLines ?? []) {
    lines.push({
      key: `TAG_RAISE:${line.tagId}`,
      code: 'TAG_RAISE',
      labelKey: 'tagRaise',
      amount: line.amount,
      meta: { name: line.name, times: line.times },
    });
  }
  for (const line of input.tagAllowanceLines ?? []) {
    lines.push({
      key: `TAG_ALLOWANCE:${line.tagId}`,
      code: 'TAG_ALLOWANCE',
      labelKey: 'tagAllowance',
      amount: line.amount,
      meta: { name: line.name, note: line.note ? ` · ${line.note}` : '' },
    });
  }
  if (overtimeHourPay !== 0 || overtimeHourHours > 0) {
    lines.push({
      code: 'OVERTIME_HOUR',
      labelKey: 'overtimeHour',
      amount: overtimeHourPay,
      meta: {
        ...(overtimeHourHours > 0 ? { hours: overtimeHourHours } : {}),
        ...(overtimeEstimated && overtimeHourHours > 0 ? { estimated: 1 } : {}),
      },
    });
  }
  if (overtimeDayPay !== 0 || overtimeDayQty > 0) {
    lines.push({
      code: 'OVERTIME_DAY',
      labelKey: 'overtimeDay',
      amount: overtimeDayPay,
      meta: {
        ...(overtimeDayQty > 0 ? { days: overtimeDayQty } : {}),
        ...(overtimeEstimated && overtimeDayQty > 0 ? { estimated: 1 } : {}),
      },
    });
  }
  if (commission !== 0) {
    lines.push({ code: 'COMMISSION', labelKey: 'commission', amount: commission });
  }
  if (penalty !== 0) {
    lines.push({ code: 'PENALTY', labelKey: 'penalty', amount: -penalty });
  }
  if (otherEarnings !== 0) {
    lines.push({ code: 'OTHER_EARNING', labelKey: 'otherEarning', amount: otherEarnings });
  }
  if (otherDeductions !== 0) {
    lines.push({ code: 'OTHER_DEDUCTION', labelKey: 'otherDeduction', amount: -otherDeductions });
  }

  return {
    period: input.period,
    baseSalary,
    overtimeHours,
    overtimeDays,
    overtimeHourPay,
    overtimeDayPay,
    commission,
    penalty,
    otherEarnings,
    otherDeductions,
    tagRaise,
    tagAllowance,
    gross,
    overtimeHourlyRate: roundMoney(hourlyRate * 100) / 100,
    overtimeDayRate: roundMoney(dayRate),
    workHoursPerDay,
    standardWorkingDays,
    overtimeEstimated,
    lines,
  };
}
