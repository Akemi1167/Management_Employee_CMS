/**
 * Định dạng số giống cổng nhân viên: nhóm hàng nghìn bằng dấu chấm, thập phân
 * bằng dấu phẩy, không đi qua Number để giữ đúng từng chữ số.
 */

export const EMPTY_TEXT = '—';

const GROUP_SEPARATOR = '.';
const DECIMAL_SEPARATOR = ',';

export function isBlankDecimal(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

function normalizeDecimal(value: unknown): string | null {
  if (isBlankDecimal(value)) return null;
  if (typeof value === 'object') {
    const wrapped = value as { $numberDecimal?: string };
    if (typeof wrapped.$numberDecimal === 'string') return wrapped.$numberDecimal;
  }
  const raw = String(value).trim();
  return /^[+-]?\d*(\.\d*)?$/.test(raw) && /\d/.test(raw) ? raw : null;
}

function groupDigits(digits: string) {
  let output = '';
  for (let index = digits.length; index > 0; index -= 3) {
    const chunk = digits.slice(Math.max(0, index - 3), index);
    output = output ? `${chunk}${GROUP_SEPARATOR}${output}` : chunk;
  }
  return output || '0';
}

export function decimalText(value: unknown, fallback = EMPTY_TEXT): string {
  const normalized = normalizeDecimal(value);
  if (normalized === null) return isBlankDecimal(value) ? fallback : String(value);

  const negative = normalized.startsWith('-');
  const unsigned = normalized.replace(/^[+-]/, '');
  const [integerPart = '0', fractionPart = ''] = unsigned.split('.');
  const fraction = fractionPart.replace(/0+$/, '');
  const body = fraction
    ? `${groupDigits(integerPart)}${DECIMAL_SEPARATOR}${fraction}`
    : groupDigits(integerPart);

  return negative && /[1-9]/.test(unsigned) ? `-${body}` : body;
}

export function moneyText(value: unknown, currency?: string | null, fallback = EMPTY_TEXT): string {
  const text = decimalText(value, fallback);
  if (text === fallback || !currency) return text;
  return `${text} ${currency}`;
}

export function daysText(value: unknown, fallback = EMPTY_TEXT): string {
  return decimalText(value, fallback);
}
