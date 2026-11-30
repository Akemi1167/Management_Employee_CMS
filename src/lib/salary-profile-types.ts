/**
 * Loại khoản hồ sơ lương — fan-out từ sync đơn BASE_SALARY trên Lark,
 * không cộng dồn vào tổng kỳ (đã ghi vào hồ sơ NV).
 */
export const SALARY_PROFILE_SATELLITE_CODES = [
  'PROBATION_SALARY',
  'CONFIRMATION',
  'RAISE_6M',
] as const;

export const SALARY_PROFILE_TYPE_CODES = [
  'BASE_SALARY',
  ...SALARY_PROFILE_SATELLITE_CODES,
] as const;

export function isSalaryProfileSatelliteCode(code: string | null | undefined) {
  if (!code) return false;
  return (SALARY_PROFILE_SATELLITE_CODES as readonly string[]).includes(code.toUpperCase());
}
