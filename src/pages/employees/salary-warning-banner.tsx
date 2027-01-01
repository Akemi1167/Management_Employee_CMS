import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PERMISSION } from '@/constants/api-endpoints';
import { fetchSalaryWarnings } from '@/services/employee.service';
import { useAuthStore } from '@/stores/auth-store';

export function SalaryWarningBanner() {
  const { t } = useTranslation();
  const canSalary = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_SALARY_READ));
  const warnings = useQuery({
    queryKey: ['salary-warnings'],
    queryFn: fetchSalaryWarnings,
    enabled: canSalary,
    staleTime: 30_000,
    retry: 1,
  });

  const total = warnings.data?.total ?? 0;
  if (!canSalary || total === 0) {
    return null;
  }

  return (
    <div
      role="status"
      className="mb-3 rounded-xl border border-[#f87171]/40 bg-[#f87171]/10 px-4 py-3 text-sm text-[#fecaca]"
    >
      {t('salaryWarnings.banner', {
        count: total,
        above: warnings.data?.aboveRaiseMax ?? 0,
        below: warnings.data?.belowProbationAndConfirmed ?? 0,
      })}{' '}
      <Link to="/salary-warnings" className="font-medium underline">
        {t('salaryWarnings.openList')}
      </Link>
    </div>
  );
}
